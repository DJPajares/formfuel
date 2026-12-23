// oxlint-disable import/no-unassigned-import -- these add Intl.PluralRules, which Hermes lacks
// and plural messages need. Every language the app adds needs its own locale data here.
import "@formatjs/intl-pluralrules/polyfill-force.js";
import "@formatjs/intl-pluralrules/locale-data/en.js";
