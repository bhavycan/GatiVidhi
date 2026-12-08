// AI Aspiration: generate interior images with Gemini, keep the good ones in a shared,
// categorised library (Cloudinary + aiimage documents) and edit or delete them later.
const mongoose = require('mongoose');
const { aiImageModel, AI_IMAGE_CATEGORIES } = require('../models/aiImageModel');
const { generateInteriorImage, NoImageError, statusOf, isNoQuota } = require('../config/gemini');
const { uploadMedia, deleteCloudinaryUrls } = require('../utils/cloudinary');
const { can } = require('../utils/teamAccess');

const FOLDER = 'ai-aspiration';
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const DATA_URL = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/;

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

// "data:image/png;base64,..." → { buffer, mimetype } or null.
const parseImage = (dataUrl) => {
  const match = typeof dataUrl === 'string' && dataUrl.match(DATA_URL);
  if (!match) return null;
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) return null;
  return { buffer, mimetype: match[1] };
};

// Owners and managers manage the whole library; designers manage what they created.
const canManage = (admin, image) => can(admin, 'allProjects') || String(image.createdBy) === String(admin._id);

const findImage = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    res.status(404).send('Image not found');
    return null;
  }
  const image = await aiImageModel.findById(req.params.id);
  if (!image) res.status(404).send('Image not found');
  return image;
};

module.exports.listAiImagesController = async (req, res) => {
  try {
    const filter = AI_IMAGE_CATEGORIES.includes(req.query.category) ? { category: req.query.category } : {};
    const images = await aiImageModel.find(filter).sort({ createdAt: -1 }).limit(500).lean();
    res.status(200).json({ images, categories: AI_IMAGE_CATEGORIES, aiEnabled: Boolean(process.env.AI_API_KEY) });
  } catch (error) {
    console.error(error);
    res.status(500).send('Could not load the images');
  }
};

// Returns a preview only; nothing is stored until the image is saved.
// Optional `spaceImage` (data URL): a photo of the empty / unfinished space to design, so the
// result keeps that room's walls, windows and camera angle. `baseImageId` edits a saved image instead.
module.exports.generateAiImageController = async (req, res) => {
  const prompt = text(req.body.prompt, 1000);
  const category = AI_IMAGE_CATEGORIES.includes(req.body.category) ? req.body.category : '';
  const style = text(req.body.style, 60);
  if (prompt.length < 3) return res.status(400).send('Describe the image you want');
  let spaceImage = null;
  if (req.body.spaceImage) {
    if (req.body.baseImageId) return res.status(400).send('Use either a photo of the space or a saved image, not both');
    const file = parseImage(req.body.spaceImage);
    if (!file) return res.status(400).send('The photo of the space must be a PNG, JPEG or WebP image up to 8 MB');
    spaceImage = { data: file.buffer.toString('base64'), mimeType: file.mimetype };
  }
  if (!process.env.AI_API_KEY) return res.status(503).send('AI image generation is not set up on the server (AI_API_KEY)');

  try {
    let baseImage = null;
    if (req.body.baseImageId) {
      const source = await findImage({ params: { id: req.body.baseImageId } }, res);
      if (!source) return;
      const response = await fetch(source.imageUrl);
      if (!response.ok) return res.status(502).send('Could not load the original image');
      baseImage = {
        data: Buffer.from(await response.arrayBuffer()).toString('base64'),
        mimeType: response.headers.get('content-type') || 'image/png',
      };
    }

    const image = await generateInteriorImage({ prompt, category, style, baseImage, spaceImage });
    res.status(200).json({ image: `data:${image.mimeType};base64,${image.data}` });
  } catch (error) {
    if (error instanceof NoImageError) return res.status(422).send(error.message);
    const status = statusOf(error);
    console.error('[AI IMAGE] generation failed:', status, error.message);
    if (isNoQuota(error)) return res.status(503).send('Image generation needs a paid Gemini plan: turn on billing for the AI_API_KEY project in Google AI Studio.');
    if (status === 429) return res.status(429).send('The AI is busy right now. Please wait a minute and try again.');
    res.status(502).send('Could not generate the image. Please try again.');
  }
};

module.exports.createAiImageController = async (req, res) => {
  const file = parseImage(req.body.image);
  const category = req.body.category;
  if (!file) return res.status(400).send('A PNG, JPEG or WebP image (up to 8 MB) is required');
  if (!AI_IMAGE_CATEGORIES.includes(category)) return res.status(400).send('Choose a category');
  const title = text(req.body.title, 120) || category;

  let imageUrl;
  try {
    imageUrl = await uploadMedia(file, FOLDER);
  } catch (error) {
    console.error('[AI IMAGE] upload failed:', error.message);
    return res.status(502).send('Could not store the image. Please try again.');
  }

  try {
    const image = await aiImageModel.create({
      title,
      category,
      prompt: text(req.body.prompt, 1000),
      style: text(req.body.style, 60),
      imageUrl,
      createdBy: req.admin._id,
      createdByName: req.admin.name || '',
    });
    res.status(201).json({ image });
  } catch (error) {
    deleteCloudinaryUrls([imageUrl]).catch(() => {});
    console.error(error);
    res.status(500).send('Could not save the image');
  }
};

// Rename, recategorise, or replace the picture itself (e.g. after an AI edit).
module.exports.updateAiImageController = async (req, res) => {
  try {
    const image = await findImage(req, res);
    if (!image) return;
    if (!canManage(req.admin, image)) return res.status(403).send('Only the person who created this image, an owner or a manager can change it');

    if (req.body.category !== undefined) {
      if (!AI_IMAGE_CATEGORIES.includes(req.body.category)) return res.status(400).send('Choose a category');
      image.category = req.body.category;
    }
    if (req.body.title !== undefined) {
      const title = text(req.body.title, 120);
      if (!title) return res.status(400).send('The title cannot be empty');
      image.title = title;
    }
    if (req.body.prompt !== undefined) image.prompt = text(req.body.prompt, 1000);

    let oldUrl = null;
    if (req.body.image !== undefined) {
      const file = parseImage(req.body.image);
      if (!file) return res.status(400).send('A PNG, JPEG or WebP image (up to 8 MB) is required');
      try {
        oldUrl = image.imageUrl;
        image.imageUrl = await uploadMedia(file, FOLDER);
      } catch (error) {
        console.error('[AI IMAGE] upload failed:', error.message);
        return res.status(502).send('Could not store the image. Please try again.');
      }
    }

    await image.save();
    if (oldUrl) deleteCloudinaryUrls([oldUrl]).catch(() => {});
    res.status(200).json({ image });
  } catch (error) {
    console.error(error);
    res.status(500).send('Could not update the image');
  }
};

module.exports.deleteAiImageController = async (req, res) => {
  try {
    const image = await findImage(req, res);
    if (!image) return;
    if (!canManage(req.admin, image)) return res.status(403).send('Only the person who created this image, an owner or a manager can delete it');
    await image.deleteOne();
    deleteCloudinaryUrls([image.imageUrl]).catch(() => {});
    res.status(200).json({ deleted: true });
  } catch (error) {
    console.error(error);
    res.status(500).send('Could not delete the image');
  }
};
