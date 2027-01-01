const PATHS = {
  search: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14Zm5 12 5 5',
  tag: 'M3 12 11 4h9v9l-8 8-9-9Zm13.5-4.5h.01',
  key: 'M8 16.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9ZM12.500 12H22m-3 0v4m-3.500-4v3',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9c.5-4 3.500-6 8-6s7.500 2 8 6',
  phone: 'M6 3h3.500l1.500 5-2.300 1.700a13 13 0 0 0 5.600 5.600L16 13l5 1.500V18a3 3 0 0 1-3 3C10 21 3 14 3 6a3 3 0 0 1 3-3Z',
  chat: 'M4 20l1.300-4A8.500 8.500 0 1 1 8.500 19L4 20Zm5-11c0 4 2.500 6 6 6.500',
  share: 'M12 15V3m0 0L8 7m4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7',
  camera: 'M4 8h3.500L9 5h6l1.500 3H20v11H4V8Zm8 8.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7Z',
  lock: 'M6 11h12v10H6V11Zm2.500 0V7.500a3.500 3.500 0 0 1 7 0V11',
  check: 'M4 12.500 9.500 18 20 7',
  flag: 'M5 21V4h13l-3 4.500 3 4.500H5',
  pin: 'M12 21s7-6.500 7-11.500a7 7 0 1 0-14 0C5 14.500 12 21 12 21Zm0-9a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z',
  box: 'M3 8l9-5 9 5v9l-9 5-9-5V8Zm0 0 9 5 9-5m-9 5v9M7.500 5.500l9 5',
  close: 'M5 5l14 14M19 5 5 19',
  plus: 'M12 4v16M4 12h16',
  minus: 'M4 12h16',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
