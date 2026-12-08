// Socket.IO wiring.
//
// Every connection is authenticated from the same JWT cookies the REST API uses
// (clients must connect with `withCredentials: true`). The browser only says which
// role it wants via `auth.role`; the server proves it from that role's cookie and
// derives the identity itself — nothing the client sends is trusted for identity.
//
//   default namespace  → AI chatbot for a logged-in client ("question" → "answer")
//   /dm namespace      → direct client ⇄ admin messaging
//       dm:message  → full message, sent to room:<clientId> (the client + admins viewing that chat)
//       dm:notify   → lightweight summary for the conversation list / unread badge, sent to
//                     admin-broadcast (owners + managers) and team:<projectId> (designers on that project)
const mongoose = require('mongoose');
const { projectModel } = require('../models/projectModel');
const { userModel } = require('../models/userModel');
const { chatMessageModel } = require('../models/chatMessageModel');
const { directMessageModel } = require('../models/directMessageModel');
const { generateReply } = require('./gemini');
const { ROLES, AuthError, verifyRoleToken, parseCookieHeader } = require('../utils/authTokens');
const { hasAllProjects, accessibleProjectIds, canAccessProject } = require('../utils/teamAccess');
const { notifyClient, notifyTeam } = require('../utils/notify');
const brand = require('./brand');

const MAX_TEXT_LENGTH = 4000;
const MAX_IMAGES = 5;
const MAX_AI_HISTORY = 6;

// Socket.IO middleware factory: authenticate as `pickRole(socket)` from cookies.
const authenticate = (pickRole) => async (socket, next) => {
  const role = pickRole(socket);
  try {
    const cookies = parseCookieHeader(socket.handshake.headers.cookie);
    const payload = await verifyRoleToken(role, cookies[ROLES[role].cookie]);
    socket.data.role = role;
    socket.data.email = payload.email;
    if (role === 'admin') socket.data.admin = payload;

    if (role === 'user') {
      const user = await userModel.findOne({ email: payload.email }).select('_id name').lean();
      if (!user) throw new AuthError('User not found');
      socket.data.clientId = String(user._id);
    }
    next();
  } catch (error) {
    next(new Error(error instanceof AuthError ? error.message : 'Authentication failed'));
  }
};

const connectSocket = (io) => {
  // ── AI chatbot (clients only) ─────────────────────────────────────────────
  io.use(authenticate(() => 'user'));

  io.on('connection', (socket) => {
    const clientId = socket.data.clientId;
    let chatHistory = [];

    // Load the project context in the background, but attach the 'question' listener
    // immediately — otherwise a question sent right after connecting is lost.
    const context = (async () => {
      const project = await projectModel.findOne({ clientId }).populate('updates').lean();
      if (!project) return null;
      const user = await userModel.findById(clientId).select('-password').lean();
      return { project, userDetails: { projectDetails: project, userInfo: user } };
    })();

    context
      .then((ctx) => {
        if (ctx) return;
        socket.emit('answer', { reply: 'No project is linked to your account yet. Our team will set it up shortly.' });
        socket.disconnect();
      })
      .catch((error) => {
        console.error('[AI CHAT] Connection error:', error);
        socket.emit('answer', { reply: 'Internal server error.' });
        socket.disconnect();
      });

    socket.on('question', async (message) => {
      if (typeof message !== 'string' || !message.trim()) return;
      const question = message.trim().slice(0, MAX_TEXT_LENGTH);
      try {
        const ctx = await context;
        if (!ctx) return;
        const reply = await generateReply(ctx.userDetails, question, chatHistory);

        chatHistory.push({ role: 'user', parts: [{ text: question }] });
        chatHistory.push({ role: 'model', parts: [{ text: reply }] });
        if (chatHistory.length > MAX_AI_HISTORY) chatHistory = chatHistory.slice(-MAX_AI_HISTORY);

        await chatMessageModel.create([
          { projectId: ctx.project._id, clientId, role: 'user', text: question },
          { projectId: ctx.project._id, clientId, role: 'model', text: reply },
        ]);

        socket.emit('answer', { reply });
      } catch (error) {
        console.error('[AI CHAT] Error generating reply:', error);
        socket.emit('answer', { reply: 'Sorry, an error occurred while processing your question.' });
      }
    });
  });

  // ── Direct client ⇄ admin messaging ───────────────────────────────────────
  const dm = io.of('/dm');
  dm.use(authenticate((socket) => (socket.handshake.auth?.role === 'admin' ? 'admin' : 'user')));

  // An admin may only talk in conversations of projects they work on (designers) or any (owners/managers).
  const adminCanUseConversation = async (admin, clientId) => {
    if (hasAllProjects(admin)) return true;
    const project = await projectModel.findOne({ clientId }).select('_id').lean();
    return Boolean(project) && canAccessProject(admin, project._id);
  };

  dm.on('connection', (socket) => {
    const { role, clientId, admin } = socket.data;
    const senderRole = role === 'admin' ? 'admin' : 'client';

    // Rooms are joined without awaiting so the listeners below are attached synchronously
    // (a message sent right after connecting must not be lost).
    if (role === 'user') socket.join(`room:${clientId}`);
    if (role === 'admin') {
      if (hasAllProjects(admin)) socket.join('admin-broadcast');
      else {
        accessibleProjectIds(admin)
          .then((ids) => ids.forEach((id) => socket.join(`team:${id}`)))
          .catch((error) => console.error('[DM] Could not load team projects:', error));
      }
    }

    // Only admins may open (join) a client's conversation, and only for their projects.
    socket.on('dm:join', async (targetClientId) => {
      if (role !== 'admin' || !mongoose.isValidObjectId(targetClientId)) return;
      try {
        if (await adminCanUseConversation(admin, targetClientId)) socket.join(`room:${targetClientId}`);
        else socket.emit('dm:error', 'You are not on the team for this project.');
      } catch (error) {
        console.error('[DM JOIN]', error);
      }
    });

    socket.on('dm:send', async ({ targetClientId, text, updateRef, approvalRef, ticketRef, images } = {}) => {
      const cleanText = typeof text === 'string' ? text.trim().slice(0, MAX_TEXT_LENGTH) : '';
      const cleanImages = Array.isArray(images)
        ? images.filter((url) => typeof url === 'string' && /^https:\/\//.test(url)).slice(0, MAX_IMAGES)
        : [];
      if (!cleanText && cleanImages.length === 0) return;

      const cid = role === 'admin' ? targetClientId : clientId;
      if (!mongoose.isValidObjectId(cid)) return socket.emit('dm:error', 'Invalid conversation.');

      try {
        if (role === 'admin' && !(await adminCanUseConversation(admin, cid))) {
          return socket.emit('dm:error', 'You are not on the team for this project.');
        }
        const project = await projectModel.findOne({ clientId: cid }).select('_id projectName').lean();
        if (!project) return socket.emit('dm:error', 'No project found. Message not saved.');

        const msgData = { clientId: cid, projectId: project._id, senderRole, text: cleanText };
        if (cleanImages.length) msgData.images = cleanImages;
        if (updateRef?.updateId) msgData.updateRef = updateRef;
        if (approvalRef?.approvalId) msgData.approvalRef = approvalRef;
        if (ticketRef?.ticketId) msgData.ticketRef = ticketRef;

        const msg = await directMessageModel.create(msgData);
        dm.to(`room:${cid}`).emit('dm:message', msg);

        const client = await userModel.findById(cid).select('name email').lean();
        const preview = msg.text || (cleanImages.length ? '📷 Photo' : '');
        dm.to('admin-broadcast').to(`team:${project._id}`).emit('dm:notify', {
          clientId: msg.clientId,
          clientName: client?.name || 'Client',
          clientEmail: client?.email || '',
          projectId: project._id,
          projectName: project.projectName,
          lastText: preview,
          lastRole: msg.senderRole,
          lastAt: msg.createdAt,
        });

        // Push only to the side that is not looking at the conversation right now.
        const present = await dm.in(`room:${cid}`).fetchSockets();
        const pushBody = preview.length > 140 ? `${preview.slice(0, 140)}…` : preview;
        if (senderRole === 'client' && !present.some((s) => s.data.role === 'admin')) {
          notifyTeam(project._id, {
            title: `${client?.name || 'Client'} · ${project.projectName}`,
            body: pushBody,
            url: '/admin/chat',
            tag: `dm-${cid}`,
            inApp: false, // the chat has its own unread badge
          });
        }
        if (senderRole === 'admin' && !present.some((s) => s.data.role === 'user')) {
          notifyClient(project._id, 'message', pushBody, { inApp: false, title: `Message from ${brand.companyName}` });
        }
      } catch (err) {
        console.error('[DM ERROR]', err);
        socket.emit('dm:error', 'Failed to send message.');
      }
    });
  });
};

module.exports = connectSocket;
