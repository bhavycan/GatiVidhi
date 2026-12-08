// Profile photos for every role.
//
//   <Avatar url name size />                         round photo, or the person's initials
//   <AvatarPicker role url name onChange size />     the same, with a camera button to add / change /
//                                                    remove the photo (POST|DELETE /<role>/avatar)
//
// Phone photos are often 5–10 MB, so the picker shrinks them in the browser (longest side 1024 px,
// JPEG) before uploading; the server crops them to a 400×400 square around the face.
import { useRef, useState } from 'react'
import axios from 'axios'
import { API_BASE } from '../../config.js'
import { errorMessage } from '../../lib/http.js'

const initialsOf = (name = '') =>
  name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || '?'

export const Avatar = ({ url, name, size = 48, className = '' }) => {
  const [broken, setBroken] = useState(false)
  const showPhoto = url && !broken
  return (
    <div
      style={{ width: size, height: size }}
      className={`rounded-full bg-[#f3a9de] border-2 border-[#883bbc] overflow-hidden flex items-center justify-center shrink-0 ${className}`}
    >
      {showPhoto ? (
        <img src={url} alt={name ? `${name}'s photo` : 'Profile photo'} className='w-full h-full object-cover' onError={() => setBroken(true)} />
      ) : (
        <span style={{ fontSize: Math.round(size * 0.38) }} className='font-bold text-[#883bbc] leading-none'>
          {initialsOf(name)}
        </span>
      )}
    </div>
  )
}

const MAX_SIDE = 1024

// Resizes in the browser; falls back to the original file if the image cannot be decoded here.
const shrink = async (file) => {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close?.()
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88))
    return blob ? new File([blob], 'avatar.jpg', { type: 'image/jpeg' }) : file
  } catch {
    return file
  }
}

export const AvatarPicker = ({ role, url, name, onChange, size = 64 }) => {
  const inputRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [error, setError] = useState('')

  const upload = async (event) => {
    const picked = event.target.files?.[0]
    event.target.value = ''
    if (!picked) return
    if (!picked.type.startsWith('image/')) return setError('Choose a photo (JPEG, PNG or WebP).')
    setBusy(true)
    setError('')
    try {
      const form = new FormData()
      form.append('avatar', await shrink(picked))
      const { data } = await axios.post(`${API_BASE}/${role}/avatar`, form)
      onChange?.(data.avatarUrl)
    } catch (err) {
      setError(errorMessage(err, 'Could not upload the photo.'))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setMenuOpen(false)
    setBusy(true)
    setError('')
    try {
      await axios.delete(`${API_BASE}/${role}/avatar`)
      onChange?.(null)
    } catch (err) {
      setError(errorMessage(err, 'Could not remove the photo.'))
    } finally {
      setBusy(false)
    }
  }

  const choose = () => {
    setMenuOpen(false)
    inputRef.current?.click()
  }

  return (
    <div className='relative shrink-0' style={{ width: size, height: size }}>
      <button
        type='button'
        onClick={() => (url ? setMenuOpen((v) => !v) : choose())}
        disabled={busy}
        aria-label={url ? 'Change profile photo' : 'Add profile photo'}
        className='block rounded-full active:scale-95 transition-transform'
      >
        <Avatar url={url} name={name} size={size} />
        <span className='absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#883bbc] border-2 border-white text-white flex items-center justify-center'>
          <i className={`${busy ? 'ri-loader-4-line animate-spin' : 'ri-camera-line'} text-xs`}></i>
        </span>
      </button>
      <input ref={inputRef} type='file' accept='image/*' className='hidden' onChange={upload} />

      {menuOpen && (
        <>
          <div className='fixed inset-0 z-40' onClick={() => setMenuOpen(false)} />
          <div className='absolute left-0 top-full mt-2 z-50 w-44 bg-white rounded-xl border border-black shadow-lg overflow-hidden text-sm font-semibold'>
            <button type='button' onClick={choose} className='w-full flex items-center gap-2 px-3 py-2.5 hover:bg-[#F7D6F3] text-left'>
              <i className='ri-image-edit-line text-[#883bbc]'></i> Change photo
            </button>
            <button type='button' onClick={remove} className='w-full flex items-center gap-2 px-3 py-2.5 hover:bg-red-50 text-red-500 text-left border-t border-gray-100'>
              <i className='ri-delete-bin-line'></i> Remove photo
            </button>
          </div>
        </>
      )}
      {error && (
        <p role='alert' className='absolute left-0 top-full mt-1 w-56 text-xs font-semibold text-red-500 z-10'>{error}</p>
      )}
    </div>
  )
}
