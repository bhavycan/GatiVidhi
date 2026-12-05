import { Component } from 'react'
import { BRAND } from '../../brand.js'

// Last line of defence: instead of a blank white screen, show a friendly page
// with a way back. Also covers lazy-loaded screens failing to download (offline,
// or a new version was deployed while the app was open).
class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('[UI crash]', error, info?.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    const isChunkError = /Loading chunk|dynamically imported module|Failed to fetch/i.test(String(error?.message))
    return (
      <div className='w-screen h-screen relative flex items-center justify-center px-8'>
        <img className='absolute inset-0 w-full h-full object-cover -z-10' src='images/background.png' alt='' />
        <div className='w-full max-w-sm bg-white/80 backdrop-blur-md rounded-2xl border border-[#883bbc]/30 shadow-xl px-6 py-8 text-center'>
          <div className='w-14 h-14 mx-auto rounded-full bg-[#F7D6F3] flex items-center justify-center mb-4'>
            <i className={`${isChunkError ? 'ri-wifi-off-line' : 'ri-emotion-unhappy-line'} text-3xl text-[#883bbc]`}></i>
          </div>
          <h1 className='text-xl font-bold'>{isChunkError ? "Couldn't load this screen" : 'Something went wrong'}</h1>
          <p className='text-sm font-semibold opacity-60 mt-2'>
            {isChunkError
              ? 'Please check your internet connection and try again.'
              : `Sorry about that. Reload ${BRAND.appName} to continue — your data is safe.`}
          </p>
          <div className='flex gap-3 mt-6'>
            <button
              onClick={() => { window.location.hash = '#/'; window.location.reload() }}
              className='flex-1 py-3 rounded-xl border border-[#883bbc] text-[#883bbc] font-semibold text-sm'
            >
              Home
            </button>
            <button
              onClick={() => window.location.reload()}
              className='flex-1 py-3 rounded-xl bg-[#883bbc] text-white font-bold text-sm'
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    )
  }
}

export default ErrorBoundary
