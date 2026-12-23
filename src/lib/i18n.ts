import type { LanguageCode } from './preferences';

export type TranslationKey =
  // Navigation & shell
  | 'nav.home'
  | 'nav.apps'
  | 'nav.games'
  | 'nav.library'
  | 'nav.categories'
  | 'nav.updates'
  | 'nav.vip'
  | 'nav.rewards'
  | 'nav.developer'
  | 'nav.becomeSeller'
  | 'nav.accountSettings'
  | 'nav.currencyAndLanguage'
  | 'nav.signIn'
  | 'nav.signOut'
  | 'nav.openMenu'
  | 'nav.notifications'
  | 'nav.noAnnouncements'
  | 'nav.searchAppsPlaceholder'
  | 'nav.searchSettingsPlaceholder'
  | 'nav.settingsResults'
  | 'nav.noSettingsMatch'
  | 'nav.viewAllResults'
  | 'nav.noAppsMatch'
  | 'nav.accessLibraryHint'
  | 'nav.tokenRewardsCenter'
  | 'nav.tokenAppsAvailable'
  | 'nav.signInToEarn'
  | 'nav.viewAll'
  | 'nav.ready'
  // Home
  | 'home.forYou'
  | 'home.install'
  | 'home.get'
  | 'home.new'
  | 'home.recommended'
  | 'home.seeAll'
  | 'home.topCharts'
  | 'home.popular'
  | 'home.trending'
  | 'home.gamesWorthPlaying'
  | 'home.inTheSpotlight'
  | 'home.browseAll'
  | 'home.staffPicks'
  | 'home.recentlyUpdated'
  | 'home.allUpdates'
  | 'home.update'
  | 'home.announcementsPromotions'
  // Catalog
  | 'catalog.appsTitle'
  | 'catalog.appsSubtitle'
  | 'catalog.gamesTitle'
  | 'catalog.gamesSubtitle'
  | 'catalog.categoriesTitle'
  | 'catalog.categoriesSubtitle'
  | 'catalog.updatesTitle'
  | 'catalog.updatesSubtitle'
  | 'catalog.searchPlaceholder'
  | 'catalog.allCategories'
  | 'catalog.all'
  | 'catalog.sortPopular'
  | 'catalog.sortRating'
  | 'catalog.sortUpdated'
  | 'catalog.sortSize'
  | 'catalog.sortName'
  | 'catalog.noMatchesTitle'
  | 'catalog.noMatchesDesc'
  | 'catalog.resetFilters'
  // Library
  | 'library.title'
  | 'library.signInPrompt'
  | 'library.signInButton'
  | 'library.downloads'
  | 'library.savedApps'
  | 'library.favoriteGames'
  | 'library.recent'
  | 'library.following'
  | 'library.updates'
  | 'library.recommended'
  | 'library.redownload'
  | 'library.emptyDownloads'
  | 'library.emptySaved'
  | 'library.emptyGames'
  | 'library.emptyRecent'
  | 'library.emptyFollowing'
  | 'library.emptyUpdates'
  // Achievement bar
  | 'ach.signInToEarn'
  | 'ach.rewardReady'
  | 'ach.claim'
  | 'ach.missions'
  // Settings & preferences
  | 'settings.title'
  | 'settings.preferencesTitle'
  | 'settings.preferencesSubtitle'
  | 'settings.currencyLabel'
  | 'settings.currencyNote'
  | 'settings.languageLabel'
  | 'settings.languageSubtitle'
  | 'settings.samplePrice'
  | 'settings.activeBadge'
  | 'settings.displayName'
  | 'settings.username'
  | 'settings.bio'
  | 'settings.uploadAvatar'
  | 'settings.notificationsTitle'
  | 'settings.notifReleases'
  | 'settings.notifUpdates'
  | 'settings.notifAnnouncements'
  | 'settings.securityTitle'
  | 'settings.emailVerified'
  | 'settings.sendVerification'
  | 'settings.resetPassword'
  | 'settings.saveChanges'
  | 'settings.saving'
  | 'settings.vipTitle'
  | 'settings.devPortalTitle'
  | 'settings.becomeSellerTitle'
  // Legal / Info pages
  | 'legal.backToMarket'
  | 'legal.summary'
  | 'legal.onThisPage'
  | 'legal.allPages'
  | 'legal.returnHome'
  // Legal links labels
  | 'legal.about'
  | 'legal.privacy'
  | 'legal.terms'
  | 'legal.dmca'
  | 'legal.guidelines'
  | 'legal.faq'
  | 'legal.contact'
  | 'legal.reportIssue';

type Dict = Record<TranslationKey, string>;

const EN: Dict = {
  'nav.home': 'Home',
  'nav.apps': 'Apps',
  'nav.games': 'Games',
  'nav.library': 'Library',
  'nav.categories': 'Categories',
  'nav.updates': 'Latest Updates',
  'nav.vip': 'Premium VIP Market',
  'nav.rewards': 'Token & Rewards Center',
  'nav.developer': 'Developer Portal',
  'nav.becomeSeller': 'Become a Seller',
  'nav.accountSettings': 'Account Settings',
  'nav.currencyAndLanguage': 'Currency & Language',
  'nav.signIn': 'Sign In',
  'nav.signOut': 'Sign Out',
  'nav.openMenu': 'Open menu panel',
  'nav.notifications': 'Notifications',
  'nav.noAnnouncements': 'No announcements yet.',
  'nav.searchAppsPlaceholder': 'Search apps, games…',
  'nav.searchSettingsPlaceholder': 'Search settings…',
  'nav.settingsResults': 'Settings Results',
  'nav.noSettingsMatch': 'No settings match',
  'nav.viewAllResults': 'View all results for',
  'nav.noAppsMatch': 'No apps matching',
  'nav.accessLibraryHint': 'Access your library & account',
  'nav.tokenRewardsCenter': 'Token & Rewards Center',
  'nav.tokenAppsAvailable': 'token apps available',
  'nav.signInToEarn': 'Sign in to earn tokens',
  'nav.viewAll': 'View all',
  'nav.ready': 'Ready',

  'home.forYou': 'For you',
  'home.install': 'Install',
  'home.get': 'Get',
  'home.new': 'New',
  'home.recommended': 'Recommended for you',
  'home.seeAll': 'See all',
  'home.topCharts': 'Top charts',
  'home.popular': 'Popular',
  'home.trending': 'Trending',
  'home.gamesWorthPlaying': 'Games worth playing',
  'home.inTheSpotlight': 'In the spotlight',
  'home.browseAll': 'Browse all',
  'home.staffPicks': 'Staff picks',
  'home.recentlyUpdated': 'Recently updated',
  'home.allUpdates': 'All updates',
  'home.update': 'Update',
  'home.announcementsPromotions': 'Announcements & Promotions',

  'catalog.appsTitle': 'Applications',
  'catalog.appsSubtitle': 'Curated tools, creative suites, security vaults, and everyday Android software.',
  'catalog.gamesTitle': 'Games',
  'catalog.gamesSubtitle': 'Atmospheric strategy, motorsport simulations, and premium mobile titles.',
  'catalog.categoriesTitle': 'Directory & Categories',
  'catalog.categoriesSubtitle': 'Search across marketplace categories by name, studio, keyword, or tag.',
  'catalog.updatesTitle': 'Latest Updates',
  'catalog.updatesSubtitle': 'Verified release notes and updated APK packages ready for installation.',
  'catalog.searchPlaceholder': 'Search by app name, developer, category, or tag…',
  'catalog.allCategories': 'All Categories',
  'catalog.all': 'All',
  'catalog.sortPopular': 'Most Downloaded',
  'catalog.sortRating': 'Highest Rated',
  'catalog.sortUpdated': 'Recently Updated',
  'catalog.sortSize': 'Smallest Size',
  'catalog.sortName': 'Name (A–Z)',
  'catalog.noMatchesTitle': 'No matching applications found',
  'catalog.noMatchesDesc': 'Try clearing your search term or selecting a different category.',
  'catalog.resetFilters': 'Reset Filters',

  'library.title': 'My Library',
  'library.signInPrompt': 'Sign in to track your download history, saved applications, favorite games, followed studios, and available updates.',
  'library.signInButton': 'Sign In to Access Library',
  'library.downloads': 'Downloads',
  'library.savedApps': 'Saved Apps',
  'library.favoriteGames': 'Favorite Games',
  'library.recent': 'Recently Viewed',
  'library.following': 'Following',
  'library.updates': 'Updates',
  'library.recommended': 'Recommended',
  'library.redownload': 'Re-download',
  'library.emptyDownloads': 'Your download history is empty. Downloaded APK versions and SHA-256 digests appear here automatically.',
  'library.emptySaved': 'No saved applications yet. Click Save on any app details page to bookmark it here.',
  'library.emptyGames': 'No favorite games saved yet.',
  'library.emptyRecent': 'Applications you inspect will appear here for quick access.',
  'library.emptyFollowing': 'You are not following any developer studios yet.',
  'library.emptyUpdates': 'All downloaded applications are on the latest verified version.',

  'ach.signInToEarn': 'Sign in to earn tokens & unlock apps',
  'ach.rewardReady': 'Reward ready',
  'ach.claim': 'Claim',
  'ach.missions': 'missions',

  'settings.title': 'Account Settings',
  'settings.preferencesTitle': 'Currency & Language',
  'settings.preferencesSubtitle': 'Customize how prices and app menus are displayed across Vortex.',
  'settings.currencyLabel': 'Display Currency',
  'settings.currencyNote': 'Prices convert using approximate display rates. Checkout payments remain verified in USD.',
  'settings.languageLabel': 'App Language',
  'settings.languageSubtitle': 'Changes the language across navigation, menus, and store screens immediately.',
  'settings.samplePrice': 'Preview',
  'settings.activeBadge': 'Active',
  'settings.displayName': 'Display name',
  'settings.username': 'Username',
  'settings.bio': 'Bio',
  'settings.uploadAvatar': 'Upload Avatar',
  'settings.notificationsTitle': 'Notification Preferences',
  'settings.notifReleases': 'New application releases',
  'settings.notifUpdates': 'Application updates',
  'settings.notifAnnouncements': 'Platform announcements',
  'settings.securityTitle': 'Security & Verification',
  'settings.emailVerified': 'Email verified',
  'settings.sendVerification': 'Send verification email',
  'settings.resetPassword': 'Reset password via email',
  'settings.saveChanges': 'Save Changes',
  'settings.saving': 'Saving…',
  'settings.vipTitle': 'VIP Membership',
  'settings.devPortalTitle': 'Developer Portal',
  'settings.becomeSellerTitle': 'Become a Seller',

  'legal.backToMarket': 'Back to Market',
  'legal.summary': 'Summary',
  'legal.onThisPage': 'On this page',
  'legal.allPages': 'All Policies & Information Pages',
  'legal.returnHome': 'Return to Vortex Premium Market',
  'legal.about': 'About Vortex Premium Market',
  'legal.privacy': 'Privacy Policy',
  'legal.terms': 'Terms of Service',
  'legal.dmca': 'DMCA / Copyright',
  'legal.guidelines': 'Developer Guidelines',
  'legal.faq': 'FAQ',
  'legal.contact': 'Contact & Support',
  'legal.reportIssue': 'Report an Issue',
};

const SW: Dict = {
  'nav.home': 'Nyumbani',
  'nav.apps': 'Apps',
  'nav.games': 'Michezo',
  'nav.library': 'Maktaba',
  'nav.categories': 'Makundi',
  'nav.updates': 'Masasisho Mapya',
  'nav.vip': 'Soko la VIP',
  'nav.rewards': 'Kituo cha Tokeni na Zawadi',
  'nav.developer': 'Developer Portal',
  'nav.becomeSeller': 'Kuwa Muuzaji',
  'nav.accountSettings': 'Mipangilio ya Akaunti',
  'nav.currencyAndLanguage': 'Sarafu na Lugha',
  'nav.signIn': 'Ingia',
  'nav.signOut': 'Toka',
  'nav.openMenu': 'Fungua menyu',
  'nav.notifications': 'Arifa',
  'nav.noAnnouncements': 'Hakuna matangazo bado.',
  'nav.searchAppsPlaceholder': 'Tafuta apps, michezo…',
  'nav.searchSettingsPlaceholder': 'Tafuta mipangilio…',
  'nav.settingsResults': 'Matokeo ya Mipangilio',
  'nav.noSettingsMatch': 'Hakuna mipangilio inayolingana na',
  'nav.viewAllResults': 'Tazama matokeo yote ya',
  'nav.noAppsMatch': 'Hakuna app inayolingana na',
  'nav.accessLibraryHint': 'Fikia maktaba na akaunti yako',
  'nav.tokenRewardsCenter': 'Kituo cha Tokeni na Zawadi',
  'nav.tokenAppsAvailable': 'apps za tokeni zinapatikana',
  'nav.signInToEarn': 'Ingia ili upate tokeni',
  'nav.viewAll': 'Tazama zote',
  'nav.ready': 'Tayari',

  'home.forYou': 'Kwa ajili yako',
  'home.install': 'Sakinisha',
  'home.get': 'Pata',
  'home.new': 'Mpya',
  'home.recommended': 'Zilizopendekezwa kwako',
  'home.seeAll': 'Tazama zote',
  'home.topCharts': 'Zinazotamba',
  'home.popular': 'Maarufu',
  'home.trending': 'Zinazovuma',
  'home.gamesWorthPlaying': 'Michezo bora ya kucheza',
  'home.inTheSpotlight': 'Kwenye kivutio',
  'home.browseAll': 'Vinjari zote',
  'home.staffPicks': 'Chaguo la wahariri',
  'home.recentlyUpdated': 'Zilizosasishwa hivi karibuni',
  'home.allUpdates': 'Masasisho yote',
  'home.update': 'Sasisha',
  'home.announcementsPromotions': 'Matangazo na Ofa',

  'catalog.appsTitle': 'Programu',
  'catalog.appsSubtitle': 'Zana zilizochaguliwa, ubunifu, usalama, na programu bora za Android.',
  'catalog.gamesTitle': 'Michezo',
  'catalog.gamesSubtitle': 'Michezo ya mkakati, mbio, na mada bora za simu.',
  'catalog.categoriesTitle': 'Orodha na Makundi',
  'catalog.categoriesSubtitle': 'Tafuta kwenye makundi yote kwa jina, studio, neno kuu, au lebo.',
  'catalog.updatesTitle': 'Masasisho Mapya',
  'catalog.updatesSubtitle': 'Maelezo ya matoleo na faili za APK zilizothibitishwa tayari kusakinishwa.',
  'catalog.searchPlaceholder': 'Tafuta kwa jina la app, developer, kundi, au lebo…',
  'catalog.allCategories': 'Makundi Yote',
  'catalog.all': 'Zote',
  'catalog.sortPopular': 'Zilizopakuliwa Zaidi',
  'catalog.sortRating': 'Zenye Alama za Juu',
  'catalog.sortUpdated': 'Zilizosasishwa Karibuni',
  'catalog.sortSize': 'Ukubwa Mdogo',
  'catalog.sortName': 'Jina (A–Z)',
  'catalog.noMatchesTitle': 'Hakuna programu zilizopatikana',
  'catalog.noMatchesDesc': 'Jaribu kufuta neno la utafutaji au chagua kundi lingine.',
  'catalog.resetFilters': 'Futa Vichujio',

  'library.title': 'Maktaba Yangu',
  'library.signInPrompt': 'Ingia ili kufuatilia historia yako ya kupakua, apps ulizohifadhi, michezo pendwa, na masasisho.',
  'library.signInButton': 'Ingia Kufikia Maktaba',
  'library.downloads': 'Zilizopakuliwa',
  'library.savedApps': 'Apps Zilizohifadhiwa',
  'library.favoriteGames': 'Michezo Pendwa',
  'library.recent': 'Zilizotazamwa Hivi Karibuni',
  'library.following': 'Unazofuata',
  'library.updates': 'Masasisho',
  'library.recommended': 'Zilizopendekezwa',
  'library.redownload': 'Pakua tena',
  'library.emptyDownloads': 'Historia yako ya kupakua ni tupu. Matoleo uliyopakua yataonekana hapa.',
  'library.emptySaved': 'Hujahifadhi programu yoyote bado.',
  'library.emptyGames': 'Hujahifadhi mchezo wowote pendwa bado.',
  'library.emptyRecent': 'Programu unazozikagua zitaonekana hapa kwa ufikiaji wa haraka.',
  'library.emptyFollowing': 'Hufuatilii studio yoyote ya watengenezaji bado.',
  'library.emptyUpdates': 'Programu zote ulizopakua ziko kwenye toleo jipya zaidi.',

  'ach.signInToEarn': 'Ingia ili upate tokeni na kufungua apps',
  'ach.rewardReady': 'Zawadi ipo tayari',
  'ach.claim': 'Dai',
  'ach.missions': 'kazi',

  'settings.title': 'Mipangilio ya Akaunti',
  'settings.preferencesTitle': 'Sarafu na Lugha',
  'settings.preferencesSubtitle': 'Badilisha jinsi bei na lugha ya app zinavyoonekana kwenye Vortex.',
  'settings.currencyLabel': 'Sarafu ya Kuonyesha Bei',
  'settings.currencyNote': 'Bei hubadilishwa kwa viwango vya makadirio kwa ajili ya kuonyesha tu. Malipo yanathibitishwa kwa USD.',
  'settings.languageLabel': 'Lugha ya App',
  'settings.languageSubtitle': 'Inabadilisha lugha kwenye menyu na kurasa zote za app mara moja.',
  'settings.samplePrice': 'Mfano',
  'settings.activeBadge': 'Imetumika',
  'settings.displayName': 'Jina la kuonyesha',
  'settings.username': 'Jina la mtumiaji',
  'settings.bio': 'Maelezo mafupi',
  'settings.uploadAvatar': 'Pakia Picha',
  'settings.notificationsTitle': 'Mipangilio ya Arifa',
  'settings.notifReleases': 'Matoleo mapya ya apps',
  'settings.notifUpdates': 'Masasisho ya apps',
  'settings.notifAnnouncements': 'Matangazo ya mfumo',
  'settings.securityTitle': 'Usalama na Uthibitisho',
  'settings.emailVerified': 'Barua pepe imethibitishwa',
  'settings.sendVerification': 'Tuma barua pepe ya uthibitisho',
  'settings.resetPassword': 'Weka upya nenosiri kwa barua pepe',
  'settings.saveChanges': 'Hifadhi Mabadiliko',
  'settings.saving': 'Inahifadhi…',
  'settings.vipTitle': 'Uanachama wa VIP',
  'settings.devPortalTitle': 'Developer Portal',
  'settings.becomeSellerTitle': 'Kuwa Muuzaji',

  'legal.backToMarket': 'Rudi Sokoni',
  'legal.summary': 'Muhtasari',
  'legal.onThisPage': 'Kwenye ukurasa huu',
  'legal.allPages': 'Sera na Kurasa Zote za Taarifa',
  'legal.returnHome': 'Rudi Vortex Premium Market',
  'legal.about': 'Kuhusu Vortex Premium Market',
  'legal.privacy': 'Sera ya Faragha',
  'legal.terms': 'Masharti ya Huduma',
  'legal.dmca': 'DMCA / Hakimiliki',
  'legal.guidelines': 'Mwongozo wa Watengenezaji',
  'legal.faq': 'Maswali Yanayoulizwa Mara kwa Mara',
  'legal.contact': 'Mawasiliano na Msaada',
  'legal.reportIssue': 'Ripoti Tatizo',
};

const FR: Dict = {
  'nav.home': 'Accueil',
  'nav.apps': 'Apps',
  'nav.games': 'Jeux',
  'nav.library': 'Bibliothèque',
  'nav.categories': 'Catégories',
  'nav.updates': 'Mises à jour',
  'nav.vip': 'Marché VIP Premium',
  'nav.rewards': 'Centre de Jetons et Récompenses',
  'nav.developer': 'Portail Développeur',
  'nav.becomeSeller': 'Devenir Vendeur',
  'nav.accountSettings': 'Paramètres du compte',
  'nav.currencyAndLanguage': 'Devise et Langue',
  'nav.signIn': 'Connexion',
  'nav.signOut': 'Déconnexion',
  'nav.openMenu': 'Ouvrir le menu',
  'nav.notifications': 'Notifications',
  'nav.noAnnouncements': 'Aucune annonce pour le moment.',
  'nav.searchAppsPlaceholder': 'Rechercher apps, jeux…',
  'nav.searchSettingsPlaceholder': 'Rechercher des paramètres…',
  'nav.settingsResults': 'Résultats des paramètres',
  'nav.noSettingsMatch': 'Aucun paramètre ne correspond à',
  'nav.viewAllResults': 'Voir tous les résultats pour',
  'nav.noAppsMatch': 'Aucune application pour',
  'nav.accessLibraryHint': 'Accédez à votre bibliothèque',
  'nav.tokenRewardsCenter': 'Centre de Jetons et Récompenses',
  'nav.tokenAppsAvailable': 'apps en jetons disponibles',
  'nav.signInToEarn': 'Connectez-vous pour gagner des jetons',
  'nav.viewAll': 'Tout voir',
  'nav.ready': 'Prêt',

  'home.forYou': 'Pour vous',
  'home.install': 'Installer',
  'home.get': 'Obtenir',
  'home.new': 'Nouveau',
  'home.recommended': 'Recommandé pour vous',
  'home.seeAll': 'Tout voir',
  'home.topCharts': 'Meilleurs classements',
  'home.popular': 'Populaire',
  'home.trending': 'Tendances',
  'home.gamesWorthPlaying': 'Jeux incontournables',
  'home.inTheSpotlight': 'À la une',
  'home.browseAll': 'Tout parcourir',
  'home.staffPicks': 'Choix de la rédaction',
  'home.recentlyUpdated': 'Mis à jour récemment',
  'home.allUpdates': 'Toutes les mises à jour',
  'home.update': 'Mettre à jour',
  'home.announcementsPromotions': 'Annonces et Promotions',

  'catalog.appsTitle': 'Applications',
  'catalog.appsSubtitle': 'Outils sélectionnés, suites créatives, coffres de sécurité et apps Android.',
  'catalog.gamesTitle': 'Jeux',
  'catalog.gamesSubtitle': 'Stratégie, simulation et titres mobiles premium.',
  'catalog.categoriesTitle': 'Répertoire et Catégories',
  'catalog.categoriesSubtitle': 'Parcourez toutes les catégories par nom, studio ou mot-clé.',
  'catalog.updatesTitle': 'Dernières mises à jour',
  'catalog.updatesSubtitle': 'Notes de version vérifiées et APK prêts à installer.',
  'catalog.searchPlaceholder': 'Rechercher par nom, développeur, catégorie ou tag…',
  'catalog.allCategories': 'Toutes les catégories',
  'catalog.all': 'Tout',
  'catalog.sortPopular': 'Les plus téléchargées',
  'catalog.sortRating': 'Mieux notées',
  'catalog.sortUpdated': 'Récemment mises à jour',
  'catalog.sortSize': 'Plus légères',
  'catalog.sortName': 'Nom (A–Z)',
  'catalog.noMatchesTitle': 'Aucune application trouvée',
  'catalog.noMatchesDesc': 'Essayez de modifier votre recherche ou de changer de catégorie.',
  'catalog.resetFilters': 'Réinitialiser les filtres',

  'library.title': 'Ma Bibliothèque',
  'library.signInPrompt': 'Connectez-vous pour suivre vos téléchargements, favoris et mises à jour.',
  'library.signInButton': 'Se connecter',
  'library.downloads': 'Téléchargements',
  'library.savedApps': 'Apps enregistrées',
  'library.favoriteGames': 'Jeux favoris',
  'library.recent': 'Vus récemment',
  'library.following': 'Abonnements',
  'library.updates': 'Mises à jour',
  'library.recommended': 'Recommandés',
  'library.redownload': 'Retélécharger',
  'library.emptyDownloads': 'Votre historique de téléchargements est vide.',
  'library.emptySaved': 'Aucune application enregistrée pour le moment.',
  'library.emptyGames': 'Aucun jeu favori enregistré.',
  'library.emptyRecent': 'Les apps consultées apparaîtront ici.',
  'library.emptyFollowing': 'Vous ne suivez aucun studio pour le moment.',
  'library.emptyUpdates': 'Toutes vos applications sont à jour.',

  'ach.signInToEarn': 'Connectez-vous pour gagner des jetons',
  'ach.rewardReady': 'Récompense prête',
  'ach.claim': 'Réclamer',
  'ach.missions': 'missions',

  'settings.title': 'Paramètres du compte',
  'settings.preferencesTitle': 'Devise et Langue',
  'settings.preferencesSubtitle': 'Personnalisez la devise d’affichage et la langue de toute l’application.',
  'settings.currencyLabel': 'Devise d’affichage',
  'settings.currencyNote': 'Conversion affichée à titre indicatif. Les paiements sont vérifiés en USD.',
  'settings.languageLabel': 'Langue de l’application',
  'settings.languageSubtitle': 'Change immédiatement la langue dans tout le marketplace.',
  'settings.samplePrice': 'Aperçu',
  'settings.activeBadge': 'Actif',
  'settings.displayName': 'Nom affiché',
  'settings.username': 'Nom d’utilisateur',
  'settings.bio': 'Bio',
  'settings.uploadAvatar': 'Changer l’avatar',
  'settings.notificationsTitle': 'Préférences de notification',
  'settings.notifReleases': 'Nouvelles sorties',
  'settings.notifUpdates': 'Mises à jour d’apps',
  'settings.notifAnnouncements': 'Annonces de la plateforme',
  'settings.securityTitle': 'Sécurité et Vérification',
  'settings.emailVerified': 'E-mail vérifié',
  'settings.sendVerification': 'Envoyer un e-mail de vérification',
  'settings.resetPassword': 'Réinitialiser le mot de passe',
  'settings.saveChanges': 'Enregistrer',
  'settings.saving': 'Enregistrement…',
  'settings.vipTitle': 'Abonnement VIP',
  'settings.devPortalTitle': 'Portail Développeur',
  'settings.becomeSellerTitle': 'Devenir Vendeur',

  'legal.backToMarket': 'Retour au marché',
  'legal.summary': 'Résumé',
  'legal.onThisPage': 'Sur cette page',
  'legal.allPages': 'Toutes les politiques et pages',
  'legal.returnHome': 'Retourner sur Vortex Premium Market',
  'legal.about': 'À propos de Vortex',
  'legal.privacy': 'Politique de confidentialité',
  'legal.terms': 'Conditions d’utilisation',
  'legal.dmca': 'DMCA / Droits d’auteur',
  'legal.guidelines': 'Guide Développeur',
  'legal.faq': 'FAQ',
  'legal.contact': 'Contact et Support',
  'legal.reportIssue': 'Signaler un problème',
};

const ES: Dict = {
  'nav.home': 'Inicio',
  'nav.apps': 'Apps',
  'nav.games': 'Juegos',
  'nav.library': 'Biblioteca',
  'nav.categories': 'Categorías',
  'nav.updates': 'Actualizaciones',
  'nav.vip': 'Mercado VIP Premium',
  'nav.rewards': 'Centro de Tokens y Premios',
  'nav.developer': 'Portal de Desarrollador',
  'nav.becomeSeller': 'Hazte Vendedor',
  'nav.accountSettings': 'Configuración de cuenta',
  'nav.currencyAndLanguage': 'Moneda e Idioma',
  'nav.signIn': 'Iniciar sesión',
  'nav.signOut': 'Cerrar sesión',
  'nav.openMenu': 'Abrir menú',
  'nav.notifications': 'Notificaciones',
  'nav.noAnnouncements': 'Sin anuncios por ahora.',
  'nav.searchAppsPlaceholder': 'Buscar apps, juegos…',
  'nav.searchSettingsPlaceholder': 'Buscar ajustes…',
  'nav.settingsResults': 'Resultados de ajustes',
  'nav.noSettingsMatch': 'Sin ajustes que coincidan con',
  'nav.viewAllResults': 'Ver todos los resultados de',
  'nav.noAppsMatch': 'Sin apps que coincidan con',
  'nav.accessLibraryHint': 'Accede a tu biblioteca y cuenta',
  'nav.tokenRewardsCenter': 'Centro de Tokens y Premios',
  'nav.tokenAppsAvailable': 'apps de tokens disponibles',
  'nav.signInToEarn': 'Inicia sesión para ganar tokens',
  'nav.viewAll': 'Ver todo',
  'nav.ready': 'Listo',

  'home.forYou': 'Para ti',
  'home.install': 'Instalar',
  'home.get': 'Obtener',
  'home.new': 'Nuevo',
  'home.recommended': 'Recomendado para ti',
  'home.seeAll': 'Ver todo',
  'home.topCharts': 'Más populares',
  'home.popular': 'Popular',
  'home.trending': 'Tendencias',
  'home.gamesWorthPlaying': 'Juegos recomendados',
  'home.inTheSpotlight': 'Destacados',
  'home.browseAll': 'Explorar todo',
  'home.staffPicks': 'Selección del equipo',
  'home.recentlyUpdated': 'Actualizado recientemente',
  'home.allUpdates': 'Todas las actualizaciones',
  'home.update': 'Actualizar',
  'home.announcementsPromotions': 'Anuncios y Promociones',

  'catalog.appsTitle': 'Aplicaciones',
  'catalog.appsSubtitle': 'Herramientas curadas, suites creativas, seguridad y software Android.',
  'catalog.gamesTitle': 'Juegos',
  'catalog.gamesSubtitle': 'Estrategia, simulación y títulos móviles premium.',
  'catalog.categoriesTitle': 'Directorio y Categorías',
  'catalog.categoriesSubtitle': 'Explora todas las categorías por nombre, estudio o etiqueta.',
  'catalog.updatesTitle': 'Últimas actualizaciones',
  'catalog.updatesSubtitle': 'Notas de versión verificadas y APK listos para instalar.',
  'catalog.searchPlaceholder': 'Buscar por nombre, desarrollador, categoría o etiqueta…',
  'catalog.allCategories': 'Todas las categorías',
  'catalog.all': 'Todo',
  'catalog.sortPopular': 'Más descargadas',
  'catalog.sortRating': 'Mejor valoradas',
  'catalog.sortUpdated': 'Recientemente actualizadas',
  'catalog.sortSize': 'Menor tamaño',
  'catalog.sortName': 'Nombre (A–Z)',
  'catalog.noMatchesTitle': 'No se encontraron aplicaciones',
  'catalog.noMatchesDesc': 'Intenta borrar tu búsqueda o elegir otra categoría.',
  'catalog.resetFilters': 'Restablecer filtros',

  'library.title': 'Mi Biblioteca',
  'library.signInPrompt': 'Inicia sesión para ver tu historial de descargas, apps guardadas y actualizaciones.',
  'library.signInButton': 'Iniciar sesión',
  'library.downloads': 'Descargas',
  'library.savedApps': 'Apps guardadas',
  'library.favoriteGames': 'Juegos favoritos',
  'library.recent': 'Vistos recientemente',
  'library.following': 'Siguiendo',
  'library.updates': 'Actualizaciones',
  'library.recommended': 'Recomendados',
  'library.redownload': 'Volver a descargar',
  'library.emptyDownloads': 'Tu historial de descargas está vacío.',
  'library.emptySaved': 'Aún no has guardado ninguna aplicación.',
  'library.emptyGames': 'Aún no has guardado juegos favoritos.',
  'library.emptyRecent': 'Las apps que inspecciones aparecerán aquí.',
  'library.emptyFollowing': 'Aún no sigues ningún estudio.',
  'library.emptyUpdates': 'Todas tus aplicaciones están actualizadas.',

  'ach.signInToEarn': 'Inicia sesión para ganar tokens',
  'ach.rewardReady': 'Premio listo',
  'ach.claim': 'Reclamar',
  'ach.missions': 'misiones',

  'settings.title': 'Configuración de cuenta',
  'settings.preferencesTitle': 'Moneda e Idioma',
  'settings.preferencesSubtitle': 'Personaliza cómo se muestran los precios y el idioma en toda la app.',
  'settings.currencyLabel': 'Moneda de visualización',
  'settings.currencyNote': 'Conversión aproximada solo para visualización. Los pagos se verifican en USD.',
  'settings.languageLabel': 'Idioma de la app',
  'settings.languageSubtitle': 'Cambia al instante el idioma de toda la tienda.',
  'settings.samplePrice': 'Vista previa',
  'settings.activeBadge': 'Activo',
  'settings.displayName': 'Nombre para mostrar',
  'settings.username': 'Usuario',
  'settings.bio': 'Biografía',
  'settings.uploadAvatar': 'Subir avatar',
  'settings.notificationsTitle': 'Preferencias de notificación',
  'settings.notifReleases': 'Nuevos lanzamientos',
  'settings.notifUpdates': 'Actualizaciones de apps',
  'settings.notifAnnouncements': 'Anuncios de la plataforma',
  'settings.securityTitle': 'Seguridad y Verificación',
  'settings.emailVerified': 'Correo verificado',
  'settings.sendVerification': 'Enviar correo de verificación',
  'settings.resetPassword': 'Restablecer contraseña por correo',
  'settings.saveChanges': 'Guardar cambios',
  'settings.saving': 'Guardando…',
  'settings.vipTitle': 'Membresía VIP',
  'settings.devPortalTitle': 'Portal de Desarrollador',
  'settings.becomeSellerTitle': 'Hazte Vendedor',

  'legal.backToMarket': 'Volver al mercado',
  'legal.summary': 'Resumen',
  'legal.onThisPage': 'En esta página',
  'legal.allPages': 'Todas las políticas e información',
  'legal.returnHome': 'Volver a Vortex Premium Market',
  'legal.about': 'Acerca de Vortex',
  'legal.privacy': 'Política de privacidad',
  'legal.terms': 'Términos de servicio',
  'legal.dmca': 'DMCA / Derechos de autor',
  'legal.guidelines': 'Guía para desarrolladores',
  'legal.faq': 'Preguntas frecuentes',
  'legal.contact': 'Contacto y Soporte',
  'legal.reportIssue': 'Reportar un problema',
};

const AR: Dict = {
  'nav.home': 'الرئيسية',
  'nav.apps': 'التطبيقات',
  'nav.games': 'الألعاب',
  'nav.library': 'المكتبة',
  'nav.categories': 'الفئات',
  'nav.updates': 'أحدث التحديثات',
  'nav.vip': 'سوق VIP المميز',
  'nav.rewards': 'مركز الرموز والمكافآت',
  'nav.developer': 'بوابة المطور',
  'nav.becomeSeller': 'كن بائعاً',
  'nav.accountSettings': 'إعدادات الحساب',
  'nav.currencyAndLanguage': 'العملة واللغة',
  'nav.signIn': 'تسجيل الدخول',
  'nav.signOut': 'تسجيل الخروج',
  'nav.openMenu': 'فتح القائمة',
  'nav.notifications': 'الإشعارات',
  'nav.noAnnouncements': 'لا توجد إعلانات بعد.',
  'nav.searchAppsPlaceholder': 'ابحث عن التطبيقات والألعاب…',
  'nav.searchSettingsPlaceholder': 'ابحث في الإعدادات…',
  'nav.settingsResults': 'نتائج الإعدادات',
  'nav.noSettingsMatch': 'لا توجد إعدادات مطابقة لـ',
  'nav.viewAllResults': 'عرض كل النتائج لـ',
  'nav.noAppsMatch': 'لا توجد تطبيقات مطابقة لـ',
  'nav.accessLibraryHint': 'الوصول إلى مكتبتك وحسابك',
  'nav.tokenRewardsCenter': 'مركز الرموز والمكافآت',
  'nav.tokenAppsAvailable': 'تطبيقات رموز متاحة',
  'nav.signInToEarn': 'سجل الدخول لكسب الرموز',
  'nav.viewAll': 'عرض الكل',
  'nav.ready': 'جاهز',

  'home.forYou': 'مخصص لك',
  'home.install': 'تثبيت',
  'home.get': 'تحميل',
  'home.new': 'جديد',
  'home.recommended': 'موصى به لك',
  'home.seeAll': 'عرض الكل',
  'home.topCharts': 'الأكثر رواجاً',
  'home.popular': 'شائع',
  'home.trending': 'رائج',
  'home.gamesWorthPlaying': 'ألعاب تستحق التجربة',
  'home.inTheSpotlight': 'تحت الأضواء',
  'home.browseAll': 'تصفح الكل',
  'home.staffPicks': 'اختيارات الفريق',
  'home.recentlyUpdated': 'محدث مؤخراً',
  'home.allUpdates': 'كل التحديثات',
  'home.update': 'تحديث',
  'home.announcementsPromotions': 'الإعلانات والعروض',

  'catalog.appsTitle': 'التطبيقات',
  'catalog.appsSubtitle': 'أدوات منتقاة وبرامج إبداعية وأمان وتطبيقات أندرويد يومية.',
  'catalog.gamesTitle': 'الألعاب',
  'catalog.gamesSubtitle': 'ألعاب استراتيجية ومحاكاة وعناوين مميزة للهاتف.',
  'catalog.categoriesTitle': 'الدليل والفئات',
  'catalog.categoriesSubtitle': 'ابحث عبر جميع الفئات بالاسم أو الاستوديو أو الوسم.',
  'catalog.updatesTitle': 'أحدث التحديثات',
  'catalog.updatesSubtitle': 'ملاحظات إصدار موثقة وحزم APK جاهزة للتثبيت.',
  'catalog.searchPlaceholder': 'ابحث بالاسم أو المطور أو الفئة…',
  'catalog.allCategories': 'جميع الفئات',
  'catalog.all': 'الكل',
  'catalog.sortPopular': 'الأكثر تحميلاً',
  'catalog.sortRating': 'الأعلى تقييماً',
  'catalog.sortUpdated': 'الأحدث تحديثاً',
  'catalog.sortSize': 'الأصغر حجماً',
  'catalog.sortName': 'الاسم (A–Z)',
  'catalog.noMatchesTitle': 'لم يتم العثور على تطبيقات مطابقة',
  'catalog.noMatchesDesc': 'حاول مسح البحث أو اختيار فئة أخرى.',
  'catalog.resetFilters': 'إعادة ضبط الفلاتر',

  'library.title': 'مكتبتي',
  'library.signInPrompt': 'سجل الدخول لمتابعة سجل التحميلات والتطبيقات المحفوظة والتحديثات.',
  'library.signInButton': 'تسجيل الدخول',
  'library.downloads': 'التحميلات',
  'library.savedApps': 'التطبيقات المحفوظة',
  'library.favoriteGames': 'الألعاب المفضلة',
  'library.recent': 'شوهد مؤخراً',
  'library.following': 'المتابَعون',
  'library.updates': 'التحديثات',
  'library.recommended': 'موصى به',
  'library.redownload': 'إعادة التحميل',
  'library.emptyDownloads': 'سجل التحميلات فارغ.',
  'library.emptySaved': 'لا توجد تطبيقات محفوظة بعد.',
  'library.emptyGames': 'لا توجد ألعاب مفضلة محفوظة بعد.',
  'library.emptyRecent': 'التطبيقات التي تتصفحها ستظهر هنا.',
  'library.emptyFollowing': 'لا تتابع أي استوديو بعد.',
  'library.emptyUpdates': 'جميع التطبيقات محدثة لأحدث إصدار.',

  'ach.signInToEarn': 'سجل الدخول لكسب الرموز وفتح التطبيقات',
  'ach.rewardReady': 'مكافأة جاهزة',
  'ach.claim': 'استلام',
  'ach.missions': 'مهام',

  'settings.title': 'إعدادات الحساب',
  'settings.preferencesTitle': 'العملة واللغة',
  'settings.preferencesSubtitle': 'خصّص عملة عرض الأسعار ولغة التطبيق بالكامل.',
  'settings.currencyLabel': 'عملة العرض',
  'settings.currencyNote': 'تحويل تقريبي للعرض فقط. تتم عمليات الدفع والتحقق بالدولار USD.',
  'settings.languageLabel': 'لغة التطبيق',
  'settings.languageSubtitle': 'يغيّر لغة القوائم والصفحات فوراً.',
  'settings.samplePrice': 'معاينة',
  'settings.activeBadge': 'مفعّل',
  'settings.displayName': 'الاسم المعروض',
  'settings.username': 'اسم المستخدم',
  'settings.bio': 'نبذة',
  'settings.uploadAvatar': 'رفع صورة',
  'settings.notificationsTitle': 'تفضيلات الإشعارات',
  'settings.notifReleases': 'إصدارات التطبيقات الجديدة',
  'settings.notifUpdates': 'تحديثات التطبيقات',
  'settings.notifAnnouncements': 'إعلانات المنصة',
  'settings.securityTitle': 'الأمان والتحقق',
  'settings.emailVerified': 'البريد الإلكتروني موثق',
  'settings.sendVerification': 'إرسال بريد التحقق',
  'settings.resetPassword': 'إعادة تعيين كلمة المرور',
  'settings.saveChanges': 'حفظ التغييرات',
  'settings.saving': 'جارٍ الحفظ…',
  'settings.vipTitle': 'عضوية VIP',
  'settings.devPortalTitle': 'بوابة المطور',
  'settings.becomeSellerTitle': 'كن بائعاً',

  'legal.backToMarket': 'العودة إلى السوق',
  'legal.summary': 'ملخص',
  'legal.onThisPage': 'في هذه الصفحة',
  'legal.allPages': 'جميع السياسات وصفحات المعلومات',
  'legal.returnHome': 'العودة إلى Vortex Premium Market',
  'legal.about': 'حول Vortex',
  'legal.privacy': 'سياسة الخصوصية',
  'legal.terms': 'شروط الخدمة',
  'legal.dmca': 'DMCA / حقوق النشر',
  'legal.guidelines': 'إرشادات المطورين',
  'legal.faq': 'الأسئلة الشائعة',
  'legal.contact': 'الاتصال والدعم',
  'legal.reportIssue': 'الإبلاغ عن مشكلة',
};

const DICTIONARIES: Record<LanguageCode, Dict> = {
  en: EN,
  sw: SW,
  fr: FR,
  es: ES,
  ar: AR,
};

export function translate(language: LanguageCode, key: TranslationKey): string {
  const dict = DICTIONARIES[language] || EN;
  return dict[key] || EN[key] || key;
}
