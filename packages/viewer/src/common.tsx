import type { ReactNode } from 'react'
export function Brand() {
  return (
    <span className="brand">
      <img src="./mark.svg" alt="" width="30" height="30" />
      TimeMachine
    </span>
  )
}
export function IconButton({
  label,
  children,
  onClick,
  active,
  disabled,
}: {
  label: string
  children: ReactNode
  onClick: () => void
  active?: boolean
  disabled?: boolean
}) {
  return (
    <button
      className={'icon ' + (active ? 'active' : '')}
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  )
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
