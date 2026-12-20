const paths = {
  language: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M2 12h20M12 2c-5 5-5 15 0 20 5-5 5-15 0-20Z',
  archive: 'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
  calendar: 'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M7 14h1m4 0h1m4 0h1M7 17h1m4 0h1',
  'create-treatment': 'M12 4v16M4 12h16',
  moon: 'M20.6 14.5A9 9 0 0 1 9.5 3.4a9 9 0 1 0 11.1 11.1Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
  dashboard: 'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
  journal: 'M5 5h15v16H5z M8 3v4m9-4v4M5 10h15m-11 5 2 2 5-4',
  inventory: 'M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4m-9 4v10M7.5 5l9 4',
  history: 'M3 21h18M5 17v-5h3v5zm6 0V4h3v13zm6 0V8h3v9z',
  patients: 'M14 20v-2a6 5 0 0 0-12 0v2M8 3a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7M15 10h7m-3.5-3.5v7',
  companions: 'M16 21v-2a7 5 0 0 0-14 0v2M9 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M16 4a4 4 0 0 1 0 7m2 4q4 1 4 6',
  notifications: 'M18 9a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8ZM10 20a2.3 2.3 0 0 0 4 0M12 2v1',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 7v5l3 2',
  menu: 'M3 6h18M3 12h18M3 18h18',
  close: 'M5 5l14 14M5 19 19 5',
  logout: 'M10 3H4v18h6m-1-9h12m-5-5 5 5-5 5',
}

export default function DashboardIcon({ name }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  )
}
