export default function Loading() {
  return (
    <div
      aria-label="Loading page"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px] overflow-hidden bg-navy/20"
    >
      <div className="h-full w-1/2 animate-loading-bar bg-gradient-to-r from-[#D4A017] via-[#FFD700] to-[#D4A017]" />
    </div>
  )
}
