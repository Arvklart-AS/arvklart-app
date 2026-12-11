// Sidene i den innloggede appen, lastet ved behov (src/lib/navigasjon/lazyPage.js). Offentlige sider og innlogging
// (LandingPage, ContactPage, LoginPage, ResetPasswordPage, GuidePage, PrivacyPage, JoinPage) importeres direkte i App.jsx:
// de forhåndsrendres og hydreres (src/seo/vitePlugin.js), og må være i hovedfilen. CategoriesPage og AccountPage
// importeres også direkte, som før de ble skilt ut i egne filer.
import { lazyPage } from './lib/navigasjon/lazyPage'

export const ProfileSetupPage = lazyPage(() => import('./pages/konto/ProfileSetupPage'))
export const EstatesPage = lazyPage(() => import('./pages/bo/EstatesPage'))
export const EstatePage = lazyPage(() => import('./pages/bo/EstatePage'))
export const EstateItemsPage = lazyPage(() => import('./pages/bo/gjenstander/EstateItemsPage'))
export const ItemDetailPage = lazyPage(() => import('./pages/bo/gjenstander/ItemDetailPage'))
export const AddItemPage = lazyPage(() => import('./pages/bo/gjenstander/AddItemPage'))
export const AddItemsPage = lazyPage(() => import('./pages/bo/gjenstander/AddItemsPage'))
export const AddChoicePage = lazyPage(() => import('./pages/bo/gjenstander/AddChoicePage'))
export const EditItemPage = lazyPage(() => import('./pages/bo/gjenstander/EditItemPage'))
export const AdminPage = lazyPage(() => import('./pages/bo/AdminPage'))
export const FounderPage = lazyPage(() => import('./pages/founder/FounderPage'))
export const TasksPage = lazyPage(() => import('./pages/bo/TasksPage'))
export const DocumentVaultPage = lazyPage(() => import('./pages/bo/DocumentVaultPage'))
export const HeirsPage = lazyPage(() => import('./pages/bo/HeirsPage'))
export const GoodwillPage = lazyPage(() => import('./pages/bo/GoodwillPage'))
export const ConflictPage = lazyPage(() => import('./pages/bo/fordeling/ConflictPage'))
export const UnwantedPage = lazyPage(() => import('./pages/bo/fordeling/UnwantedPage'))
export const DistributionPage = lazyPage(() => import('./pages/bo/fordeling/DistributionPage'))
export const StatusPage = lazyPage(() => import('./pages/bo/StatusPage'))
export const PracticalPage = lazyPage(() => import('./pages/bo/PracticalPage'))

// Toppfeltet, demostripen og bunnteksten i appen (med CSS-en for appen) er også bare for innloggede
export const TopBar = lazyPage(() => import('./components/felles/TopBar'), m => m.default, { shell: true })
export const DemoBanner = lazyPage(() => import('./components/felles/TopBar'), m => m.DemoBanner, { shell: true })
export const AppFooter = lazyPage(() => import('./components/felles/TopBar'), m => m.AppFooter, { shell: true })

const ALL = [ProfileSetupPage, EstatesPage, EstatePage, EstateItemsPage, ItemDetailPage, AddItemPage, AddItemsPage, AddChoicePage, EditItemPage,
  AdminPage, FounderPage, TasksPage, DocumentVaultPage, HeirsPage, GoodwillPage, ConflictPage, UnwantedPage, DistributionPage, StatusPage, PracticalPage]

// Etter innlogging hentes resten av appen i bakgrunnen når nettleseren er ledig, så navigering ikke venter på nett.
export function preloadAppPages() {
  const run = () => ALL.forEach(p => p.preload())
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 3000 })
  else setTimeout(run, 1500)
}
