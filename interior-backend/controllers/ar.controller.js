const { arDesignModel } = require('../models/arDesignModel');
const { projectModel } = require('../models/projectModel');
const { userModel } = require('../models/userModel');
const { uploadRawFile, deleteCloudinaryUrls } = require('../utils/cloudinary');

const isGlb = (file) => /\.glb$/i.test(file?.originalname || '');

// POST /ar/upload — admin uploads a .glb model for a project
module.exports.uploadArDesignController = async (req, res) => {
  const { projectId, title } = req.body;
  if (!projectId || !title?.trim()) return res.status(400).send('Project and title are required');
  if (!req.file) return res.status(400).send('GLB file is required');
  if (!isGlb(req.file)) return res.status(400).send('Only .glb files are supported');

  try {
    if (!(await projectModel.exists({ _id: projectId }))) return res.status(404).send('Project not found');

    const glbUrl = await uploadRawFile(req.file, 'ar-designs', 'glb');
    const design = await arDesignModel.create({ projectId, title: title.trim(), glbUrl });
    res.status(201).json(design);
  } catch (err) {
    console.error('[AR UPLOAD ERROR]', err);
    res.status(500).send('Upload failed');
  }
};

// GET /ar/project/:projectId — admin lists designs of any project
module.exports.getArDesignsByProjectController = async (req, res) => {
  try {
    const designs = await arDesignModel.find({ projectId: req.params.projectId }).sort({ createdAt: -1 });
    res.json(designs);
  } catch (err) {
    console.error('[AR LIST ERROR]', err);
    res.status(500).send('Failed to fetch AR designs');
  }
};

// GET /ar/my — client lists designs of their own project
module.exports.getMyArDesignsController = async (req, res) => {
  try {
    const user = await userModel.findOne({ email: req.user.email }).select('_id').lean();
    const project = user ? await projectModel.findOne({ clientId: user._id }).select('_id').lean() : null;
    if (!project) return res.json([]);
    const designs = await arDesignModel.find({ projectId: project._id }).sort({ createdAt: -1 });
    res.json(designs);
  } catch (err) {
    console.error('[AR MY LIST ERROR]', err);
    res.status(500).send('Failed to fetch AR designs');
  }
};

// PATCH /ar/replace/:id — admin swaps the .glb file of an existing design
module.exports.replaceArDesignController = async (req, res) => {
  if (!req.file) return res.status(400).send('GLB file is required');
  if (!isGlb(req.file)) return res.status(400).send('Only .glb files are supported');

  try {
    const design = await arDesignModel.findById(req.params.id);
    if (!design) return res.status(404).send('Design not found');

    const oldUrl = design.glbUrl;
    design.glbUrl = await uploadRawFile(req.file, 'ar-designs', 'glb');
    await design.save();
    deleteCloudinaryUrls([oldUrl]).catch(() => {});

    res.json(design);
  } catch (err) {
    console.error('[AR REPLACE ERROR]', err);
    res.status(500).send('Replace failed');
  }
};

// DELETE /ar/:id — admin removes a design and its file
module.exports.deleteArDesignController = async (req, res) => {
  try {
    const design = await arDesignModel.findByIdAndDelete(req.params.id);
    if (!design) return res.status(404).send('Design not found');
    deleteCloudinaryUrls([design.glbUrl]).catch(() => {});
    res.json({ success: true });
  } catch (err) {
    console.error('[AR DELETE ERROR]', err);
    res.status(500).send('Delete failed');
  }
};
