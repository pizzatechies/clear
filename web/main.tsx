import './fonts.css'
import './styles.css'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, createHashRouter, Outlet } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { IS_APP } from './api.ts'
import { Crash } from './components/Crash.tsx'
import { Layout } from './components/Layout.tsx'
import { Loading } from './components/Page.tsx'
import { Browse } from './pages/Browse.tsx'
import { Product } from './pages/Product.tsx'
import { SessionProvider } from './session.tsx'

// Most visits only browse, so everything else is fetched when it is first needed.
const Account = lazy(() => import('./pages/Account.tsx'))
const Admin = lazy(() => import('./pages/Admin.tsx'))
const ProductForm = lazy(() => import('./pages/ProductForm.tsx'))
const Sell = lazy(() => import('./pages/Sell.tsx'))
const SellerForm = lazy(() => import('./pages/SellerForm.tsx'))
const Subscribe = lazy(() => import('./pages/Subscribe.tsx'))
const SignIn = lazy(() => import('./pages/SignIn.tsx').then((m) => ({ default: m.SignIn })))
const SignUp = lazy(() => import('./pages/SignIn.tsx').then((m) => ({ default: m.SignUp })))
const Reset = lazy(() => import('./pages/SignIn.tsx').then((m) => ({ default: m.Reset })))
const About = lazy(() => import('./pages/Info.tsx').then((m) => ({ default: m.About })))
const Terms = lazy(() => import('./pages/Info.tsx').then((m) => ({ default: m.Terms })))
const Privacy = lazy(() => import('./pages/Info.tsx').then((m) => ({ default: m.Privacy })))
const NotFound = lazy(() => import('./pages/Info.tsx').then((m) => ({ default: m.NotFound })))

// The demo is one file at an address of its own, so its pages come after a #.
const createRouter = import.meta.env.VITE_HASH_ROUTES ? createHashRouter : createBrowserRouter
const router = createRouter([
  {
    element: <Layout />,
    errorElement: <Crash />,
    children: [
      {
        errorElement: <Crash />,
        element: <Suspense fallback={<Loading />}><Outlet /></Suspense>,
        children: [
          { path: '/', element: <Browse /> },
          { path: '/p/:id', element: <Product /> },
          { path: '/subscribe', element: <Subscribe /> },
          { path: '/signin', element: <SignIn /> },
          { path: '/signup', element: <SignUp /> },
          { path: '/reset', element: <Reset /> },
          { path: '/sell', element: <Sell /> },
          { path: '/sell/profile', element: <SellerForm /> },
          { path: '/sell/new', element: <ProductForm /> },
          { path: '/sell/edit/:id', element: <ProductForm /> },
          { path: '/account', element: <Account /> },
          { path: '/admin', element: <Admin /> },
          { path: '/about', element: <About /> },
          { path: '/terms', element: <Terms /> },
          { path: '/privacy', element: <Privacy /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
])

if (IS_APP) {
  // Android's back button goes back a screen, and leaves the app only from the first one.
  void import('@capacitor/app').then(({ App }) => App.addListener('backButton', ({ canGoBack }) => (canGoBack ? history.back() : App.minimizeApp())))
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SessionProvider>
      <RouterProvider router={router} />
    </SessionProvider>
  </StrictMode>,
)
