const _ = require('lodash')
const dotize = require('dotize')
const i18nMW = require('i18next-express-middleware')
const i18next = require('i18next')
const Promise = require('bluebird')
const fs = require('fs-extra')
const path = require('path')
const yaml = require('js-yaml')

/* global WIKI */

module.exports = {
  engine: null,
  namespaces: [],
  init() {
    this.namespaces = [...WIKI.data.localeNamespaces]
    this.engine = i18next
    this.engine.init({
      initImmediate: false,
      load: 'currentOnly',
      lowerCaseLng: true,
      ns: this.namespaces,
      defaultNS: 'common',
      saveMissing: false,
      lng: WIKI.config.lang.code,
      fallbackLng: ['pt-br', 'en']
    })

    // Load bundled PT-BR synchronously first so UI strings are ready immediately
    const activeLang = String(WIKI.config.lang.code || 'en').toLowerCase()
    if (activeLang === 'en' || activeLang === 'pt-br') {
      this.loadPtBrBundle(activeLang)
    }
    this.loadPtBrBundle('pt-br')

    // Load current language + namespaces from DB
    this.refreshNamespaces(true)

    return this
  },
  /**
   * Load bundled PT-BR resource overlay for the target locale
   *
   * @param {String} targetLocale Target locale code
   */
  loadPtBrBundle(targetLocale) {
    try {
      const bundlePath = path.join(WIKI.SERVERPATH, 'locales/pt-br.json')
      const ptBrEntries = fs.readJsonSync(bundlePath)
      if (_.isPlainObject(ptBrEntries)) {
        _.forOwn(ptBrEntries, (data, ns) => {
          if (!this.namespaces.includes(ns)) {
            this.namespaces.push(ns)
          }
          this.engine.addResourceBundle(targetLocale, ns, data, true, true)
        })
        return true
      }
    } catch (err) {
      WIKI.logger.warn(`Failed to load bundled pt-br.json for ${targetLocale}: ${err.message}`)
    }
    return false
  },
  /**
   * Attach i18n middleware for Express
   *
   * @param {Object} app Express Instance
   */
  attachMiddleware (app) {
    app.use(i18nMW.handle(this.engine))
  },
  /**
   * Get all entries for a specific locale and namespace
   *
   * @param {String} locale Locale code
   * @param {String} namespace Namespace
   */
  async getByNamespace(locale, namespace) {
    const targetLocale = String(locale || '').toLowerCase()
    if (this.engine.hasResourceBundle(targetLocale, namespace)) {
      let data = this.engine.getResourceBundle(targetLocale, namespace)
      return _.map(dotize.convert(data), (value, key) => {
        return {
          key,
          value
        }
      })
    } else {
      throw new Error('Invalid locale or namespace')
    }
  },
  /**
   * Load entries from the DB for a single locale
   *
   * @param {String} locale Locale code
   * @param {*} opts Additional options
   */
  async loadLocale(locale, opts = { silent: false }) {
    const targetLocale = String(locale || '').toLowerCase()
    const res = await WIKI.models.locales.query().findOne('code', targetLocale)
    let loadedAny = false
    if (res) {
      if (_.isPlainObject(res.strings)) {
        _.forOwn(res.strings, (data, ns) => {
          if (!this.namespaces.includes(ns)) {
            this.namespaces.push(ns)
          }
          this.engine.addResourceBundle(targetLocale, ns, data, true, true)
        })
        loadedAny = true
      }
    }

    // -> Apply bundled PT-BR localization across UI namespaces
    if (targetLocale === 'pt-br' || targetLocale === 'en') {
      const bundleLoaded = this.loadPtBrBundle(targetLocale)
      if (bundleLoaded) {
        loadedAny = true
      }
    }

    if (!loadedAny && !opts.silent) {
      throw new Error('No such locale in local store.')
    }

    // -> Load dev locale files if present
    if (WIKI.IS_DEBUG) {
      try {
        const devEntriesRaw = await fs.readFile(path.join(WIKI.SERVERPATH, `locales/${targetLocale}.yml`), 'utf8')
        if (devEntriesRaw) {
          const devEntries = yaml.safeLoad(devEntriesRaw)
          _.forOwn(devEntries, (data, ns) => {
            if (!this.namespaces.includes(ns)) {
              this.namespaces.push(ns)
            }
            this.engine.addResourceBundle(targetLocale, ns, data, true, true)
          })
          WIKI.logger.info(`Loaded dev locales from ${targetLocale}.yml`)
        }
      } catch (err) {
        // ignore
      }
    }
  },
  /**
   * Reload all namespaces for all active locales from the DB
   *
   * @param {Boolean} silent No error on fail
   */
  async refreshNamespaces (silent = false) {
    await this.loadLocale(WIKI.config.lang.code, { silent })
    if (String(WIKI.config.lang.code || '').toLowerCase() !== 'pt-br') {
      await this.loadLocale('pt-br', { silent: true })
    }
    if (WIKI.config.lang.namespacing) {
      for (let ns of WIKI.config.lang.namespaces) {
        await this.loadLocale(ns, { silent })
      }
    }
  },
  /**
   * Set the active locale
   *
   * @param {String} locale Locale code
   */
  async setCurrentLocale(locale) {
    await Promise.fromCallback(cb => {
      return this.engine.changeLanguage(locale, cb)
    })
  }
}
