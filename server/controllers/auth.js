/* global WIKI */

const express = require('express')
const ExpressBrute = require('express-brute')
const BruteKnex = require('../helpers/brute-knex')
const router = express.Router()
const _ = require('lodash')
const commonHelper = require('../helpers/common')
const { logSecurityAuditEvent, extractClientIp } = require('../helpers/security-audit-logger')
const { logUserActivity, logDiagnosticError, primeUserTelemetryCache } = require('../helpers/user-activity-logger')

const bruteforce = new ExpressBrute(new BruteKnex({
  createTable: true,
  knex: WIKI.models.knex
}), {
  freeRetries: 5,
  minWait: 5 * 60 * 1000, // 5 minutes
  maxWait: 60 * 60 * 1000, // 1 hour
  failCallback: (req, res, next) => {
    logSecurityAuditEvent({
      category: 'auth',
      outcome: 'blocked',
      reason: 'bruteforce_rate_limit',
      path: req.path,
      ip: extractClientIp(req),
      userAgent: req.get('user-agent') || null
    })
    res.status(401).send('Too many failed attempts. Try again later.')
  }
})

const appsCatalog = require('../detran/apps/catalog')

/**
 * Login form
 */
router.get('/login', async (req, res, next) => {
  _.set(res.locals, 'pageMeta.title', 'Login')

  // -> Fluxo de redirecionamento para aplicação satélite (?returnApp=)
  if (req.query.returnApp) {
    try {
      await appsCatalog.ensureInitialized()
    } catch (err) {}
    if (appsCatalog.isValidAppId(req.query.returnApp)) {
      const returnApp = appsCatalog.getApp(req.query.returnApp)
      if (returnApp && returnApp.isComingSoon) {
        return res.render('login', {})
      }
      // Se o utilizador já estiver autenticado na Intranet, redireciona imediatamente com login_hint
      if (req.user && req.user.id !== 2 && appsCatalog.hasAccess(returnApp, req.user)) {
        logUserActivity({
          req,
          event: 'APP_LAUNCHED',
          category: 'apps',
          action: 'launch',
          outcome: 'success',
          target: `app:${returnApp.slug || returnApp.id}`,
          details: {
            appSlug: returnApp.slug || returnApp.id,
            appName: returnApp.nome,
            authType: returnApp.authType,
            source: 'login_returnApp'
          }
        })
        return res.redirect(appsCatalog.buildSsoUrl(returnApp, req.user))
      }
      // Caso contrário, armazena returnApp em cookie para redirecionar pós-login
      res.cookie('returnApp', req.query.returnApp.trim().toLowerCase(), {
        maxAge: 15 * 60 * 1000,
        path: '/',
        httpOnly: false,
        sameSite: 'lax',
        secure: req.secure || req.headers['x-forwarded-proto'] === 'https'
      })
    }
  }

  if (req.query.legacy || (req.get('user-agent') && req.get('user-agent').indexOf('Trident') >= 0)) {
    const { formStrategies, socialStrategies } = await WIKI.models.authentication.getStrategiesForLegacyClient()
    res.render('legacy/login', {
      err: false,
      formStrategies,
      socialStrategies
    })
  } else {
    // -> Bypass Login
    if (WIKI.config.auth.autoLogin && !req.query.all) {
      const stg = await WIKI.models.authentication.query().orderBy('order').first()
      const stgInfo = _.find(WIKI.data.authentication, ['key', stg.strategyKey])
      if (!stgInfo.useForm) {
        return res.redirect(`/login/${stg.key}`)
      }
    }
    // -> Show Login
    const bgUrl = !_.isEmpty(WIKI.config.auth.loginBgUrl) ? WIKI.config.auth.loginBgUrl : '/_assets/img/splash/1.jpg'
    const hideLocal = Boolean(WIKI.config.auth && (WIKI.config.auth.hideLocal === true || WIKI.config.auth.hideLocal === 'true' || WIKI.config.auth.hideLocal === 1 || WIKI.config.auth.hideLocal === '1'))
    res.render('login', { bgUrl, hideLocal })
  }
})

/**
 * Social Strategies Login
 */
router.get('/login/:strategy', async (req, res, next) => {
  try {
    await WIKI.models.users.login({
      strategy: req.params.strategy
    }, { req, res })
  } catch (err) {
    logUserActivity({
      req,
      event: 'USER_LOGIN_FAILED',
      category: 'auth',
      action: 'login',
      outcome: 'error',
      target: `strategy:${req.params.strategy}`,
      details: {
        strategy: req.params.strategy,
        mode: 'sso_init',
        reason: err && err.message ? err.message : 'login_init_failed'
      }
    })
    logDiagnosticError(err, {
      req,
      event: 'AUTH_INIT_ERROR',
      category: 'auth',
      severity: 'warn'
    })
    next(err)
  }
})

/**
 * Social Strategies Callback
 */
router.all('/login/:strategy/callback', async (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'POST') { return next() }

  try {
    const authResult = await WIKI.models.users.login({
      strategy: req.params.strategy
    }, { req, res })
    res.cookie('jwt', authResult.jwt, commonHelper.getCookieOpts())
    const loggedInUser = authResult.user || req.user || null
    if (loggedInUser) {
      await primeUserTelemetryCache(loggedInUser)
    }
    logSecurityAuditEvent({
      req,
      user: loggedInUser,
      category: 'auth',
      outcome: 'allowed',
      strategy: req.params.strategy,
      userId: (loggedInUser && loggedInUser.id) || null,
      userEmail: (loggedInUser && loggedInUser.email) || null,
      ip: extractClientIp(req),
      userAgent: req.get('user-agent') || null
    })
    logUserActivity({
      req,
      user: loggedInUser,
      event: 'USER_LOGIN',
      category: 'auth',
      action: 'login',
      outcome: 'success',
      target: `strategy:${req.params.strategy}`,
      details: {
        strategy: req.params.strategy,
        mode: 'sso_callback'
      }
    })

    // -> 1. Redirecionamento pós-login para aplicação satélite (?returnApp=)
    const returnAppId = req.cookies['returnApp'] || req.query.returnApp
    if (returnAppId) {
      try {
        await appsCatalog.ensureInitialized()
      } catch (err) {}
      if (appsCatalog.isValidAppId(returnAppId)) {
        res.clearCookie('returnApp')
        const targetApp = appsCatalog.getApp(returnAppId)
        const authenticatedUser = authResult.user || req.user
        if (targetApp && !targetApp.isComingSoon && authenticatedUser && appsCatalog.hasAccess(targetApp, authenticatedUser)) {
          const ssoUrl = appsCatalog.buildSsoUrl(targetApp, authenticatedUser)
          if (ssoUrl) {
            logUserActivity({
              req,
              user: authenticatedUser,
              event: 'APP_LAUNCHED',
              category: 'apps',
              action: 'launch',
              outcome: 'success',
              target: `app:${targetApp.slug || targetApp.id}`,
              details: {
                appSlug: targetApp.slug || targetApp.id,
                appName: targetApp.nome,
                authType: targetApp.authType,
                source: 'post_login_returnApp'
              }
            })
            return res.redirect(ssoUrl)
          }
        }
      }
    }

    const loginRedirect = req.cookies['loginRedirect']
    const isValidRedirect = loginRedirect && loginRedirect.startsWith('/') && !loginRedirect.startsWith('//') && !loginRedirect.includes('://')
    if (loginRedirect === '/' && authResult.redirect) {
      res.clearCookie('loginRedirect')
      res.redirect(authResult.redirect)
    } else if (isValidRedirect) {
      res.clearCookie('loginRedirect')
      res.redirect(loginRedirect)
    } else {
      if (loginRedirect) {
        res.clearCookie('loginRedirect')
      }
      if (authResult.redirect) {
        res.redirect(authResult.redirect)
      } else {
        res.redirect('/')
      }
    }
  } catch (err) {
    logUserActivity({
      req,
      event: 'USER_LOGIN_FAILED',
      category: 'auth',
      action: 'login',
      outcome: 'error',
      target: `strategy:${req.params.strategy}`,
      details: {
        strategy: req.params.strategy,
        mode: 'sso_callback',
        reason: err && err.message ? err.message : 'login_failed'
      }
    })
    logDiagnosticError(err, {
      req,
      event: 'AUTH_CALLBACK_ERROR',
      category: 'auth',
      severity: 'warn'
    })
    next(err)
  }
})

/**
 * LEGACY - Login form handling
 */
router.post('/login', bruteforce.prevent, async (req, res, next) => {
  _.set(res.locals, 'pageMeta.title', 'Login')
  if (req.query.legacy || (req.get('user-agent') && req.get('user-agent').indexOf('Trident') >= 0)) {
    try {
      const authResult = await WIKI.models.users.login({
        strategy: req.body.strategy,
        username: req.body.user,
        password: req.body.pass
      }, { req, res })
      req.brute.reset()
      res.cookie('jwt', authResult.jwt, commonHelper.getCookieOpts())
      const legacyUser = authResult.user || req.user || null
      if (legacyUser) {
        await primeUserTelemetryCache(legacyUser)
      }
      logUserActivity({
        req,
        user: legacyUser,
        event: 'USER_LOGIN',
        category: 'auth',
        action: 'login',
        outcome: 'success',
        target: `strategy:${req.body.strategy || 'local'}`,
        details: {
          strategy: req.body.strategy || 'local',
          mode: 'legacy_form'
        }
      })

      // -> Redirecionamento pós-login para aplicação satélite (?returnApp=)
      const returnAppId = req.cookies['returnApp'] || req.query.returnApp
      if (returnAppId) {
        try {
          await appsCatalog.ensureInitialized()
        } catch (err) {}
        if (appsCatalog.isValidAppId(returnAppId)) {
          res.clearCookie('returnApp')
          const targetApp = appsCatalog.getApp(returnAppId)
          const authenticatedUser = authResult.user || req.user
          if (targetApp && !targetApp.isComingSoon && authenticatedUser && appsCatalog.hasAccess(targetApp, authenticatedUser)) {
            const ssoUrl = appsCatalog.buildSsoUrl(targetApp, authenticatedUser)
            if (ssoUrl) {
              return res.redirect(ssoUrl)
            }
          }
        }
      }

      res.redirect('/')
    } catch (err) {
      logUserActivity({
        req,
        event: 'USER_LOGIN_FAILED',
        category: 'auth',
        action: 'login',
        outcome: 'blocked',
        target: `strategy:${(req.body && req.body.strategy) || 'local'}`,
        details: {
          strategy: (req.body && req.body.strategy) || 'local',
          mode: 'legacy_form',
          reason: err && err.message ? err.message : 'invalid_credentials'
        }
      })
      const { formStrategies, socialStrategies } = await WIKI.models.authentication.getStrategiesForLegacyClient()
      res.render('legacy/login', {
        err,
        formStrategies,
        socialStrategies
      })
    }
  } else {
    res.redirect('/login')
  }
})

/**
 * Logout
 */
router.get('/logout', async (req, res) => {
  const currentUser = req.user || null
  logUserActivity({
    req,
    user: currentUser,
    event: 'USER_LOGOUT',
    category: 'auth',
    action: 'logout',
    outcome: 'success',
    target: 'session'
  })
  const redirURL = await WIKI.models.users.logout({ req, res })
  req.logout()
  res.clearCookie('jwt')
  res.redirect(redirURL)
})

/**
 * Register form
 */
router.get('/register', async (req, res, next) => {
  _.set(res.locals, 'pageMeta.title', 'Register')
  const localStrg = await WIKI.models.authentication.getStrategy('local')
  if (localStrg.selfRegistration) {
    res.render('register')
  } else {
    next(new WIKI.Error.AuthRegistrationDisabled())
  }
})

/**
 * Verify
 */
router.get('/verify/:token', bruteforce.prevent, async (req, res, next) => {
  try {
    const usr = await WIKI.models.userKeys.validateToken({ kind: 'verify', token: req.params.token })
    await WIKI.models.users.query().patch({ isVerified: true }).where('id', usr.id)
    req.brute.reset()
    if (WIKI.config.auth.enforce2FA) {
      res.redirect('/login')
    } else {
      const result = await WIKI.models.users.refreshToken(usr)
      res.cookie('jwt', result.token, commonHelper.getCookieOpts())
      res.redirect('/')
    }
  } catch (err) {
    logDiagnosticError(err, {
      req,
      event: 'AUTH_VERIFY_ERROR',
      category: 'auth',
      severity: 'warn'
    })
    next(err)
  }
})

/**
 * Reset Password
 */
router.get('/login-reset/:token', bruteforce.prevent, async (req, res, next) => {
  try {
    const usr = await WIKI.models.userKeys.validateToken({ kind: 'resetPwd', token: req.params.token })
    if (!usr) {
      throw new Error('Invalid Token')
    }
    req.brute.reset()

    const changePwdContinuationToken = await WIKI.models.userKeys.generateToken({
      userId: usr.id,
      kind: 'changePwd'
    })
    const bgUrl = !_.isEmpty(WIKI.config.auth.loginBgUrl) ? WIKI.config.auth.loginBgUrl : '/_assets/img/splash/1.jpg'
    const hideLocal = Boolean(WIKI.config.auth && (WIKI.config.auth.hideLocal === true || WIKI.config.auth.hideLocal === 'true' || WIKI.config.auth.hideLocal === 1 || WIKI.config.auth.hideLocal === '1'))
    res.render('login', { bgUrl, hideLocal, changePwdContinuationToken })
  } catch (err) {
    logDiagnosticError(err, {
      req,
      event: 'AUTH_RESET_ERROR',
      category: 'auth',
      severity: 'warn'
    })
    next(err)
  }
})

/**
 * JWT Public Endpoints
 */
router.get('/.well-known/jwk.json', function (req, res, next) {
  res.json(WIKI.config.certs.jwk)
})
router.get('/.well-known/jwk.pem', function (req, res, next) {
  res.send(WIKI.config.certs.public)
})

module.exports = router
