// Profile photos for every role (client, team member, worker), one shared implementation.
//
//   POST   /<role>/avatar   multipart field "avatar" (JPEG / PNG / WebP, max 5 MB)  → { avatarUrl }
//   DELETE /<role>/avatar                                                         → { avatarUrl: null }
//
// The photo is cropped to a 400×400 square around the face by Cloudinary (gatividhi/avatars) and its
// URL is stored as `avatarUrl` on the account; the old photo is deleted from Cloudinary.
const { uploadAvatarImage, deleteCloudinaryUrls } = require('./cloudinary');

const MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

// `findSelf(req)` → the Mongoose query for the logged-in account of that role.
const avatarControllers = (model, findSelf, label) => ({
  upload: async (req, res) => {
    const file = req.file;
    if (!file) return res.status(400).send('Choose a photo to upload');
    if (!IMAGE_TYPES.includes(file.mimetype)) return res.status(400).send('The photo must be a JPEG, PNG or WebP image');
    if (file.size > MAX_BYTES) return res.status(400).send('The photo must be smaller than 5 MB');
    try {
      const account = await model.findOne(findSelf(req)).select('avatarUrl');
      if (!account) return res.status(404).send('Account not found');
      const avatarUrl = await uploadAvatarImage(file);
      const old = account.avatarUrl;
      account.avatarUrl = avatarUrl;
      await account.save({ validateModifiedOnly: true });
      if (old) deleteCloudinaryUrls([old]).catch(() => {});
      res.status(200).json({ avatarUrl });
    } catch (error) {
      console.error(`[${label} AVATAR]`, error?.message || error);
      res.status(500).send('Could not upload the photo. Please try again.');
    }
  },
  remove: async (req, res) => {
    try {
      const account = await model.findOneAndUpdate(findSelf(req), { $set: { avatarUrl: null } }, { projection: { avatarUrl: 1 } }).lean();
      if (!account) return res.status(404).send('Account not found');
      if (account.avatarUrl) deleteCloudinaryUrls([account.avatarUrl]).catch(() => {});
      res.status(200).json({ avatarUrl: null });
    } catch (error) {
      console.error(`[${label} AVATAR REMOVE]`, error?.message || error);
      res.status(500).send('Something went wrong');
    }
  },
});

module.exports = { avatarControllers };
