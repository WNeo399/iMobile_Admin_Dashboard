import router from './router'
import store from './store'
import { Message } from 'element-ui'
import NProgress from 'nprogress'
import 'nprogress/nprogress.css'
import { getToken } from '@/utils/auth'
import { isPathMatch } from '@/utils/validate'
import { isRelogin } from '@/utils/request'
import auth from '@/plugins/auth'

NProgress.configure({ showSpinner: false })

// /stock/<token>: the customer stock chat — the token in the link is the key.
const whiteList = ['/login', '/stock/*']

const isWhiteList = (path) => {
  return whiteList.some(pattern => isPathMatch(pattern, path))
}

// Every matched route record (parent + child) must pass its meta gate.
const isRouteAllowed = (to) => {
  return to.matched.every(record => {
    const meta = record.meta || {}
    // Hidden from these roles even when they hold the permission (same rule
    // as the sidebar in store/modules/permission.js).
    if (auth.excludedByRoles(meta)) return false
    if (meta.permissions) return auth.hasPermiOr(meta.permissions)
    if (meta.roles) return auth.hasRoleOr(meta.roles)
    return true
  })
}

// iMobile Warehouse Staff (2026-12-16): an account holding ONLY this role
// lives on the PDA picking page — no other page, no sidebar. Anything else
// it opens (home, a bookmarked page, 401 / 404) lands on /pick. Combined with
// another role it keeps that role's pages as usual.
const PICK_PAGE = '/pick'
const isPickOnly = () => {
  const roles = store.getters.roles || []
  return roles.length > 0 && roles.every(r => r === 'imobile-warehouse-staff')
}

router.beforeEach((to, from, next) => {
  NProgress.start()
  if (getToken()) {
    to.meta.title && store.dispatch('settings/setTitle', to.meta.title)
    /* has token*/
    if (to.path === '/login') {
      next({ path: '/' })
      NProgress.done()
    } else if (isWhiteList(to.path)) {
      next()
    } else {
      if (store.getters.roles.length === 0) {
        isRelogin.show = true
        // Load the user's profile/role/permissions, then build the filtered
        // sidebar. Re-enter the route so the permission check below runs.
        store.dispatch('GetInfo').then(() => {
          isRelogin.show = false
          store.dispatch('GenerateRoutes').then(() => {
            next({ ...to, replace: true })
          })
        }).catch(err => {
          store.dispatch('LogOut').then(() => {
            Message.error(err)
            next({ path: '/login' })
          })
        })
      } else if (isPickOnly() && to.path !== PICK_PAGE) {
        next({ path: PICK_PAGE, replace: true })
        NProgress.done()
      } else if (isRouteAllowed(to)) {
        next()
      } else {
        next({ path: '/401' })
        NProgress.done()
      }
    }
  } else {
    // 没有token
    if (isWhiteList(to.path)) {
      // 在免登录白名单，直接进入
      next()
    } else {
      next(`/login?redirect=${encodeURIComponent(to.fullPath)}`) // 否则全部重定向到登录页
      NProgress.done()
    }
  }
})

router.afterEach(() => {
  NProgress.done()
})
