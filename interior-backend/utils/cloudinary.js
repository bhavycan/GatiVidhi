// Cloudinary upload/delete helpers shared by every controller that stores media.
// Files arrive from multer's memory storage, so we stream the buffer straight to
// Cloudinary (no base64 copy of a 200 MB video in memory).
const crypto = require('crypto');
const cloudinary = require('cloudinary').v2;

const ROOT_FOLDER = 'gatividhi';
const VIDEO_MIMETYPES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/x-msvideo', 'video/avi'];

const isVideo = (file) => VIDEO_MIMETYPES.includes(file.mimetype);
const splitMedia = (files = []) => ({
  images: files.filter((f) => !isVideo(f)),
  videos: files.filter(isVideo),
});

const uploadBuffer = (buffer, options) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (err, result) => (err ? reject(err) : resolve(result)));
    stream.end(buffer);
  });

// Upload an image or video; Cloudinary assigns a unique public id inside the folder.
const uploadMedia = async (file, folder) => {
  const result = await uploadBuffer(file.buffer, {
    folder: `${ROOT_FOLDER}/${folder}`,
    resource_type: isVideo(file) ? 'video' : 'image',
  });
  return result.secure_url;
};

// Profile photo: a 400×400 square cropped around the face, stored small (auto quality / format on delivery).
const uploadAvatarImage = async (file) => {
  const result = await uploadBuffer(file.buffer, {
    folder: `${ROOT_FOLDER}/avatars`,
    resource_type: 'image',
    transformation: [{ width: 400, height: 400, crop: 'fill', gravity: 'face' }, { quality: 'auto:good' }],
  });
  return result.secure_url;
};

const uploadMediaFiles = (files = [], folder) => Promise.all(files.map((f) => uploadMedia(f, folder)));

// Upload a non-media file (PDF, GLB). Raw assets keep their extension in the public id
// so the delivered URL ends in .pdf/.glb, which viewers such as Scene Viewer rely on.
const uploadRawFile = async (file, folder, extension) => {
  const id = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${extension}`;
  const result = await uploadBuffer(file.buffer, {
    public_id: `${ROOT_FOLDER}/${folder}/${id}`,
    resource_type: 'raw',
  });
  return result.secure_url;
};

// https://res.cloudinary.com/<cloud>/<type>/upload/[v123/]<public_id>[.ext]
const parseCloudinaryUrl = (url) => {
  if (typeof url !== 'string' || !url.includes('res.cloudinary.com')) return null;
  const parts = url.split('?')[0].split('/');
  const uploadIdx = parts.indexOf('upload');
  if (uploadIdx < 1) return null;
  const resourceType = parts[uploadIdx - 1];
  const rest = parts.slice(uploadIdx + 1);
  if (/^v\d+$/.test(rest[0])) rest.shift();
  if (!rest.length) return null;
  const path = decodeURIComponent(rest.join('/'));
  // Image/video public ids exclude the extension; raw public ids include it.
  const publicId = resourceType === 'raw' ? path : path.replace(/\.[^/.]+$/, '');
  return { resourceType, publicId };
};

// Best-effort delete of any Cloudinary URLs; never throws. Non-Cloudinary URLs are ignored.
const deleteCloudinaryUrls = async (urls = []) => {
  const assets = urls.map(parseCloudinaryUrl).filter(Boolean);
  const results = await Promise.allSettled(
    assets.map(({ publicId, resourceType }) => cloudinary.uploader.destroy(publicId, { resource_type: resourceType }))
  );
  const failed = results.filter((r) => r.status === 'rejected').length;
  if (failed) console.warn(`[CLOUDINARY] ${failed}/${assets.length} asset deletions failed`);
  return assets.length;
};

module.exports = {
  isVideo,
  splitMedia,
  uploadMedia,
  uploadMediaFiles,
  uploadAvatarImage,
  uploadRawFile,
  parseCloudinaryUrl,
  deleteCloudinaryUrls,
};
