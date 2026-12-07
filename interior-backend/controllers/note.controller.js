const { noteModel } = require('../models/noteModel');

// Notes are personal: a member only ever sees and changes their own (owners also keep
// the notes written before team accounts existed).
const ownNotes = (admin) =>
  admin.teamRole === 'owner'
    ? { $or: [{ adminId: admin._id }, { adminId: null }] }
    : { adminId: admin._id };

module.exports.noteGetAllController = async (req, res) => {
  try {
    const notes = await noteModel.find(ownNotes(req.admin)).sort({ createdAt: -1 }).lean();
    res.status(200).json(notes);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

module.exports.noteCreateController = async (req, res) => {
  const { title, body } = req.body;
  if (!title?.trim()) return res.status(400).json({ message: 'Title is required' });

  try {
    const note = await noteModel.create({ title: title.trim(), body: body?.trim() || '', adminId: req.admin._id });
    res.status(201).json(note);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

module.exports.noteToggleController = async (req, res) => {
  const { id } = req.body;
  if (!id) return res.status(400).json({ message: 'id is required' });

  try {
    const note = await noteModel.findOne({ _id: id, ...ownNotes(req.admin) });
    if (!note) return res.status(404).json({ message: 'Note not found' });
    note.done = !note.done;
    await note.save();
    res.status(200).json(note);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};

module.exports.noteDeleteController = async (req, res) => {
  const { id } = req.body;
  if (!id) return res.status(400).json({ message: 'id is required' });

  try {
    const note = await noteModel.findOneAndDelete({ _id: id, ...ownNotes(req.admin) });
    if (!note) return res.status(404).json({ message: 'Note not found' });
    res.status(200).json({ message: 'Note deleted' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Something went wrong' });
  }
};
