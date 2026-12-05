const UpdateCore = ({ updateCount }) => {
  return (
    <>
      <div className="background w-full h-full   absolute bg-gradient-to-t from-[#F7D6F3] to-transparent -z-10  top-0 left-0"></div>
                  <h3 className='font-bold text-2xl'>{updateCount === null ? '—' : updateCount}</h3>
                  <h2 className='font-bold text-sm text-[#883bbc] flex items-center gap-1'><i className='ri-megaphone-line'></i>Updates</h2>
    </>
  )
}

export default UpdateCore