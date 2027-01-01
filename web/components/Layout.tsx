import { Link, NavLink, Outlet, ScrollRestoration } from 'react-router'
import { APP_NAME, CREDIT } from '../../shared/catalog.ts'
import { IS_APP } from '../api.ts'
import { useSession } from '../session.tsx'
import { Icon, type IconName } from './Icon.tsx'

const TABS: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: 'Browse', icon: 'search' },
  { to: '/sell', label: 'Sell free', icon: 'tag' },
  { to: '/subscribe', label: 'Subscribe', icon: 'key' },
  { to: '/account', label: 'Account', icon: 'user' },
]

export function Layout() {
  const { user, config } = useSession()
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <div className="wrap top-row">
          <Link to="/" className="logo" aria-label={`${APP_NAME}, home`}>{APP_NAME}</Link>
          <nav className="tabs" aria-label="Main">
            {TABS.map(({ to, label, icon }) => (
              <NavLink key={to} to={to} end={to === '/'}>
                <Icon name={icon} />
                <span>{to === '/account' && user === null ? 'Sign in' : to === '/subscribe' && user?.hasAccess ? 'My access' : label}</span>
              </NavLink>
            ))}
            {user?.isAdmin && (
              <NavLink to="/admin" className="admin-tab">
                <Icon name="flag" />
                <span>Admin</span>
              </NavLink>
            )}
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="bottom">
        <div className="wrap">
          <nav aria-label="About Clear">
            <Link to="/about">About Clear</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/privacy">Privacy</Link>
            {!IS_APP && config?.androidUrl && <a href={config.androidUrl}>Get the Android app</a>}
          </nav>
          <Credit />
        </div>
      </footer>
      <ScrollRestoration />
    </>
  )
}

export function Credit() {
  return (
    <p className="credit">
      {CREDIT.text}{' '}
      <a href={CREDIT.url} target="_blank" rel="noopener">{CREDIT.name}</a>
    </p>
  )
}
