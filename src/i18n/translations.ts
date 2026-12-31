import type {LanguageCode, LanguageMeta, UserRole} from '../types/ride';

export const LANGUAGES: LanguageMeta[] = [
  {code: 'fr', name: 'Français', nativeName: 'Français', dir: 'ltr'},
  {code: 'en', name: 'English', nativeName: 'English', dir: 'ltr'},
  {code: 'mg', name: 'Malagasy', nativeName: 'Malagasy', dir: 'ltr'},
  {code: 'de', name: 'Deutsch', nativeName: 'Deutsch', dir: 'ltr'},
  {code: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl'},
  {code: 'it', name: 'Italiano', nativeName: 'Italiano', dir: 'ltr'},
  {code: 'ru', name: 'Russian', nativeName: 'Русский', dir: 'ltr'},
  {code: 'zh', name: 'Chinese', nativeName: '中文', dir: 'ltr'},
];

export interface TranslationDict {
  appTagline: string;
  localModeBadge: string;
  nav: {
    workspace: string;
    messages: string;
    history: string;
    places: string;
    profile: string;
    signOut: string;
  };
  roles: Record<UserRole, string>;
  auth: {
    title: string;
    subtitle: string;
    signInTab: string;
    signUpTab: string;
    fullName: string;
    email: string;
    phone: string;
    companyName: string;
    chooseRole: string;
    signInBtn: string;
    signUpBtn: string;
    quickSwitch: string;
    adminExcludedNote: string;
    identifierPlaceholder: string;
    passwordPlaceholder: string;
    forgotPassword: string;
    forgotPasswordHelp: string;
    createAccountBtn: string;
    backToSignIn: string;
    googleSignInBtn: string;
    logInto: string;
    copyright: string;
  };
  booking: {
    whereTo: string;
    pickup: string;
    dropoff: string;
    chooseVehicle: string;
    aiEstimateBtn: string;
    offlineEstimateLabel: string;
    confirmBtn: string;
    payment: string;
    promoPlaceholder: string;
    notePlaceholder: string;
    offlineQueueTitle: string;
    syncNow: string;
  };
  map: {
    plan: string;
    satellite: string;
    eco: string;
    locateMe: string;
  };
  driver: {
    online: string;
    offline: string;
    gpsLive: string;
    earningsToday: string;
    accept: string;
    decline: string;
    arrived: string;
    startRide: string;
    finishRide: string;
  };
  common: {
    save: string;
    cancel: string;
    close: string;
    send: string;
    encryptedLabel: string;
  };
}

export const TRANSLATIONS: Record<LanguageCode, TranslationDict> = {
  fr: {
    appTagline: 'Mobilité bajaj & multi-rôles à Nosy Be',
    localModeBadge: 'Mode local autonome',
    nav: {
      workspace: 'Espace',
      messages: 'Messages',
      history: 'Trajets',
      places: 'Lieux',
      profile: 'Profil',
      signOut: 'Déconnexion',
    },
    roles: {
      passenger: 'Passager',
      driver: 'Chauffeur',
      enterprise: 'Entreprise',
      partner: 'Partenaire',
      admin: 'Administrateur',
    },
    auth: {
      title: 'Bienvenue sur nosyRide',
      subtitle: 'Réservez un bajaj, gérez une flotte ou pilotez vos courses à Nosy Be.',
      signInTab: 'Connexion',
      signUpTab: 'Inscription directe',
      fullName: 'Nom complet',
      email: 'Adresse e-mail',
      phone: 'Téléphone',
      companyName: 'Nom de l’entreprise / hôtel',
      chooseRole: 'Votre rôle',
      signInBtn: 'Accéder à mon espace',
      signUpBtn: 'Créer et ouvrir mon espace',
      quickSwitch: 'Changement de compte',
      adminExcludedNote: 'L’inscription publique est réservée aux comptes clients.',
      identifierPlaceholder: 'E-mail',
      passwordPlaceholder: 'Mot de passe',
      forgotPassword: 'Mot de passe oublié ?',
      forgotPasswordHelp: 'Saisissez votre adresse e-mail puis cliquez sur « Mot de passe oublié ? » pour recevoir un lien de réinitialisation.',
      createAccountBtn: 'Créer un compte',
      backToSignIn: 'Retour à la connexion',
      googleSignInBtn: 'Continuer avec Google',
      logInto: 'Connexion à',
      copyright: '© Copyright 2027 nosyRide. Tous droits réservés.',
    },
    booking: {
      whereTo: 'Où allez-vous ?',
      pickup: 'Départ',
      dropoff: 'Destination',
      chooseVehicle: 'Choisir un véhicule',
      aiEstimateBtn: 'Estimation IA',
      offlineEstimateLabel: 'Tarif hors-ligne',
      confirmBtn: 'Commander',
      payment: 'Paiement',
      promoPlaceholder: 'Code promo',
      notePlaceholder: 'Précision chauffeur',
      offlineQueueTitle: 'course(s) en file d’attente locale',
      syncNow: 'Synchroniser',
    },
    map: {
      plan: 'Plan',
      satellite: 'Satellite',
      eco: 'Éco',
      locateMe: 'Me localiser',
    },
    driver: {
      online: 'En ligne',
      offline: 'Hors ligne',
      gpsLive: 'GPS en direct',
      earningsToday: 'Revenus du jour',
      accept: 'Accepter',
      decline: 'Refuser',
      arrived: 'Je suis arrivé',
      startRide: 'Démarrer la course',
      finishRide: 'Terminer la course',
    },
    common: {
      save: 'Enregistrer',
      cancel: 'Annuler',
      close: 'Fermer',
      send: 'Envoyer',
      encryptedLabel: 'Chiffré E2E local',
    },
  },
  en: {
    appTagline: 'Bajaj mobility & multi-role platform in Nosy Be',
    localModeBadge: 'Local offline mode',
    nav: {
      workspace: 'Workspace',
      messages: 'Messages',
      history: 'Rides',
      places: 'Places',
      profile: 'Profile',
      signOut: 'Sign out',
    },
    roles: {
      passenger: 'Passenger',
      driver: 'Driver',
      enterprise: 'Enterprise',
      partner: 'Partner',
      admin: 'Administrator',
    },
    auth: {
      title: 'Welcome to nosyRide',
      subtitle: 'Book a bajaj, manage a fleet, or dispatch guest rides across Nosy Be.',
      signInTab: 'Sign in',
      signUpTab: 'Direct sign up',
      fullName: 'Full name',
      email: 'Email address',
      phone: 'Phone number',
      companyName: 'Company / Hotel name',
      chooseRole: 'Choose your role',
      signInBtn: 'Enter workspace',
      signUpBtn: 'Create & open workspace',
      quickSwitch: 'Local preview accounts (all 5 roles)',
      adminExcludedNote: 'Public sign-up excludes Administrator accounts.',
      identifierPlaceholder: 'Email or mobile number',
      passwordPlaceholder: 'Password',
      forgotPassword: 'Forgot password?',
      forgotPasswordHelp: 'Use Google Sign-In for account-backed authentication, or sign in locally with your registered email.',
      createAccountBtn: 'Create new account',
      backToSignIn: 'Back to log in',
      googleSignInBtn: 'Continue with Google',
      logInto: 'Log into',
      copyright: '© Copyright 2027 nosyRide. All rights reserved.',
    },
    booking: {
      whereTo: 'Where to?',
      pickup: 'Pickup',
      dropoff: 'Destination',
      chooseVehicle: 'Select vehicle',
      aiEstimateBtn: 'AI Estimate',
      offlineEstimateLabel: 'Offline fare',
      confirmBtn: 'Book',
      payment: 'Payment',
      promoPlaceholder: 'Promo code',
      notePlaceholder: 'Driver note',
      offlineQueueTitle: 'ride(s) queued offline',
      syncNow: 'Sync now',
    },
    map: {
      plan: 'Map',
      satellite: 'Satellite',
      eco: 'Eco',
      locateMe: 'Locate me',
    },
    driver: {
      online: 'Online',
      offline: 'Offline',
      gpsLive: 'Live GPS',
      earningsToday: 'Today’s earnings',
      accept: 'Accept',
      decline: 'Decline',
      arrived: 'Arrived',
      startRide: 'Start ride',
      finishRide: 'Complete ride',
    },
    common: {
      save: 'Save',
      cancel: 'Cancel',
      close: 'Close',
      send: 'Send',
      encryptedLabel: 'Local E2E encrypted',
    },
  },
  mg: {
    appTagline: 'Fifamoivoizana bajaj sy tolotra maro ao Nosy Be',
    localModeBadge: 'Fomba eo an-toerana',
    nav: {
      workspace: 'Sehatra',
      messages: 'Hafatra',
      history: 'Dia',
      places: 'Toerana',
      profile: 'Kaonty',
      signOut: 'Hivoaka',
    },
    roles: {
      passenger: 'Mpandeha',
      driver: 'Mpamily',
      enterprise: 'Orinasa',
      partner: 'Mpiara-miasa',
      admin: 'Mpitantana',
    },
    auth: {
      title: 'Tongasoa eto amin’ny nosyRide',
      subtitle: 'Manaova famandrihana bajaj na tantano ny fiara ao Nosy Be.',
      signInTab: 'Miditra',
      signUpTab: 'Misoratra anarana',
      fullName: 'Anarana feno',
      email: 'Adiresy mailaka',
      phone: 'Finday',
      companyName: 'Anaran’ny orinasa / hotely',
      chooseRole: 'Safidio ny andraikitra',
      signInBtn: 'Hiditra',
      signUpBtn: 'Hamorona sy hiditra',
      quickSwitch: 'Kaonty fitsapana eo an-toerana (5)',
      adminExcludedNote: 'Tsy afaka misoratra anarana ho Mpitantana ny daholobe.',
      identifierPlaceholder: 'Mailaka na laharan-taroby',
      passwordPlaceholder: 'Teny miafina',
      forgotPassword: 'Adino ve ny teny miafina?',
      forgotPasswordHelp: 'Mampiasà Google raha te hiditra azo antoka, na ampidiro ny mailakao eo an-toerana.',
      createAccountBtn: 'Hamorona kaonty',
      backToSignIn: 'Hiverina amin’ny fidirana',
      googleSignInBtn: 'Hanohy amin’ny Google',
      logInto: 'Hiditra ao amin’ny',
      copyright: '© Copyright 2027 nosyRide. Zo rehetra voatokana.',
    },
    booking: {
      whereTo: 'Ho aiza ianao?',
      pickup: 'Fiaingana',
      dropoff: 'Fahatongavana',
      chooseVehicle: 'Safidio ny fiara',
      aiEstimateBtn: 'Tombana IA',
      offlineEstimateLabel: 'Sarany tsy misy aterineto',
      confirmBtn: 'Hamandrika',
      payment: 'Fandoavana',
      promoPlaceholder: 'Kaody fihenam-bidy',
      notePlaceholder: 'Fanamarihana',
      offlineQueueTitle: 'dia miandry fandefasana',
      syncNow: 'Ampifandraiso',
    },
    map: {
      plan: 'Sarintany',
      satellite: 'Zanabolana',
      eco: 'Eko',
      locateMe: 'Toerako',
    },
    driver: {
      online: 'Miasa',
      offline: 'Tsy miasa',
      gpsLive: 'GPS mivantana',
      earningsToday: 'Vola miditra androany',
      accept: 'Ekena',
      decline: 'Lavina',
      arrived: 'Tonga',
      startRide: 'Hanomboka ny dia',
      finishRide: 'Famaranana ny dia',
    },
    common: {
      save: 'Tehirizo',
      cancel: 'Aoka ihany',
      close: 'Akatona',
      send: 'Alefaso',
      encryptedLabel: 'Voafehy E2E eo an-toerana',
    },
  },
  de: {
    appTagline: 'Bajaj-Mobilität & Multi-Rollen-Plattform auf Nosy Be',
    localModeBadge: 'Lokaler Offline-Modus',
    nav: {
      workspace: 'Bereich',
      messages: 'Nachrichten',
      history: 'Fahrten',
      places: 'Orte',
      profile: 'Profil',
      signOut: 'Abmelden',
    },
    roles: {
      passenger: 'Fahrgast',
      driver: 'Fahrer',
      enterprise: 'Unternehmen',
      partner: 'Partner',
      admin: 'Administrator',
    },
    auth: {
      title: 'Willkommen bei nosyRide',
      subtitle: 'Bajaj buchen, Flotte steuern oder Gästefahrten auf Nosy Be disponieren.',
      signInTab: 'Anmelden',
      signUpTab: 'Registrieren',
      fullName: 'Vollständiger Name',
      email: 'E-Mail-Adresse',
      phone: 'Telefonnummer',
      companyName: 'Firmen- / Hotelname',
      chooseRole: 'Rolle wählen',
      signInBtn: 'Zum Bereich',
      signUpBtn: 'Erstellen & öffnen',
      quickSwitch: 'Lokale Vorschau-Konten (5 Rollen)',
      adminExcludedNote: 'Admin-Konten sind von der öffentlichen Registrierung ausgeschlossen.',
      identifierPlaceholder: 'E-Mail oder Handynummer',
      passwordPlaceholder: 'Passwort',
      forgotPassword: 'Passwort vergessen?',
      forgotPasswordHelp: 'Nutzen Sie Google für eine sichere Anmeldung oder geben Sie Ihre lokale E-Mail ein.',
      createAccountBtn: 'Neues Konto erstellen',
      backToSignIn: 'Zurück zur Anmeldung',
      googleSignInBtn: 'Mit Google fortfahren',
      logInto: 'Anmelden bei',
      copyright: '© Copyright 2027 nosyRide. Alle Rechte vorbehalten.',
    },
    booking: {
      whereTo: 'Wohin geht es?',
      pickup: 'Start',
      dropoff: 'Ziel',
      chooseVehicle: 'Fahrzeug wählen',
      aiEstimateBtn: 'KI-Schätzung',
      offlineEstimateLabel: 'Offline-Tarif',
      confirmBtn: 'Buchen',
      payment: 'Zahlung',
      promoPlaceholder: 'Promocode',
      notePlaceholder: 'Hinweis für Fahrer',
      offlineQueueTitle: 'Fahrt(en) lokal vorgemerkt',
      syncNow: 'Synchronisieren',
    },
    map: {
      plan: 'Karte',
      satellite: 'Satellit',
      eco: 'Öko',
      locateMe: 'Standort',
    },
    driver: {
      online: 'Online',
      offline: 'Offline',
      gpsLive: 'Live-GPS',
      earningsToday: 'Heutige Einnahmen',
      accept: 'Annehmen',
      decline: 'Ablehnen',
      arrived: 'Angekommen',
      startRide: 'Fahrt starten',
      finishRide: 'Fahrt beenden',
    },
    common: {
      save: 'Speichern',
      cancel: 'Abbrechen',
      close: 'Schließen',
      send: 'Senden',
      encryptedLabel: 'Lokal E2E-verschlüsselt',
    },
  },
  ar: {
    appTagline: 'تنقّل بالتوك توك وإدارة متعددة الأدوار في نوزي بي',
    localModeBadge: 'وضع محلي مستقل',
    nav: {
      workspace: 'المساحة',
      messages: 'الرسائل',
      history: 'الرحلات',
      places: 'الأماكن',
      profile: 'الحساب',
      signOut: 'تسجيل الخروج',
    },
    roles: {
      passenger: 'راكب',
      driver: 'سائق',
      enterprise: 'شركة',
      partner: 'شريك',
      admin: 'مدير النظام',
    },
    auth: {
      title: 'مرحباً بك في nosyRide',
      subtitle: 'احجز باجاج أو أدِر أسطولك أو رحلات ضيوفك في نوزي بي.',
      signInTab: 'دخول',
      signUpTab: 'تسجيل مباشر',
      fullName: 'الاسم الكامل',
      email: 'البريد الإلكتروني',
      phone: 'رقم الهاتف',
      companyName: 'اسم الشركة / الفندق',
      chooseRole: 'اختر الدور',
      signInBtn: 'الدخول إلى مساحتك',
      signUpBtn: 'إنشاء وفتح الحساب',
      quickSwitch: 'حسابات تجربة محلية (٥ أدوار)',
      adminExcludedNote: 'التسجيل العام لا يشمل حساب المدير.',
      identifierPlaceholder: 'البريد الإلكتروني أو رقم الهاتف',
      passwordPlaceholder: 'كلمة المرور',
      forgotPassword: 'هل نسيت كلمة المرور؟',
      forgotPasswordHelp: 'استخدم تسجيل الدخول عبر Google للوصول الآمن أو أدخل بريدك المحلي المسجّل.',
      createAccountBtn: 'إنشاء حساب جديد',
      backToSignIn: 'العودة إلى تسجيل الدخول',
      googleSignInBtn: 'المتابعة عبر Google',
      logInto: 'تسجيل الدخول إلى',
      copyright: '© Copyright 2027 nosyRide. جميع الحقوق محفوظة.',
    },
    booking: {
      whereTo: 'إلى أين تتجه؟',
      pickup: 'نقطة الانطلاق',
      dropoff: 'الوجهة',
      chooseVehicle: 'اختر المركبة',
      aiEstimateBtn: 'تقدير ذكي',
      offlineEstimateLabel: 'سعر دون اتصال',
      confirmBtn: 'تأكيد الحجز',
      payment: 'الدفع',
      promoPlaceholder: 'رمز الخصم',
      notePlaceholder: 'ملاحظة للسائق',
      offlineQueueTitle: 'رحلة في الانتظار المحلي',
      syncNow: 'مزامنة',
    },
    map: {
      plan: 'خريطة',
      satellite: 'قمر صناعي',
      eco: 'اقتصادي',
      locateMe: 'موقعي',
    },
    driver: {
      online: 'متصل',
      offline: 'غير متصل',
      gpsLive: 'GPS مباشر',
      earningsToday: 'أرباح اليوم',
      accept: 'قبول',
      decline: 'رفض',
      arrived: 'وصلت',
      startRide: 'بدء الرحلة',
      finishRide: 'إنهاء الرحلة',
    },
    common: {
      save: 'حفظ',
      cancel: 'إلغاء',
      close: 'إغلاق',
      send: 'إرسال',
      encryptedLabel: 'تشفير محلي E2E',
    },
  },
  it: {
    appTagline: 'Mobilità bajaj e gestione multi-ruolo a Nosy Be',
    localModeBadge: 'Modalità locale offline',
    nav: {
      workspace: 'Spazio',
      messages: 'Messaggi',
      history: 'Corse',
      places: 'Luoghi',
      profile: 'Profilo',
      signOut: 'Esci',
    },
    roles: {
      passenger: 'Passeggero',
      driver: 'Autista',
      enterprise: 'Azienda',
      partner: 'Partner',
      admin: 'Amministratore',
    },
    auth: {
      title: 'Benvenuto su nosyRide',
      subtitle: 'Prenota un bajaj o gestisci la flotta e gli ospiti a Nosy Be.',
      signInTab: 'Accedi',
      signUpTab: 'Registrazione diretta',
      fullName: 'Nome completo',
      email: 'Email',
      phone: 'Telefono',
      companyName: 'Nome azienda / hotel',
      chooseRole: 'Scegli il ruolo',
      signInBtn: 'Entra nello spazio',
      signUpBtn: 'Crea e apri',
      quickSwitch: 'Cambio account',
      adminExcludedNote: 'La registrazione pubblica esclude gli account Admin.',
      identifierPlaceholder: 'Email',
      passwordPlaceholder: 'Password',
      forgotPassword: 'Password dimenticata?',
      forgotPasswordHelp: 'Inserisci la tua email e clicca su « Password dimenticata? » per ricevere un link di ripristino.',
      createAccountBtn: 'Crea nuovo account',
      backToSignIn: 'Torna all’accesso',
      googleSignInBtn: 'Continua con Google',
      logInto: 'Accedi a',
      copyright: '© Copyright 2027 nosyRide. Tutti i diritti riservati.',
    },
    booking: {
      whereTo: 'Dove vai?',
      pickup: 'Partenza',
      dropoff: 'Destinazione',
      chooseVehicle: 'Scegli veicolo',
      aiEstimateBtn: 'Stima IA',
      offlineEstimateLabel: 'Tariffa offline',
      confirmBtn: 'Prenota',
      payment: 'Pagamento',
      promoPlaceholder: 'Codice promo',
      notePlaceholder: 'Nota autista',
      offlineQueueTitle: 'corsa/e in coda locale',
      syncNow: 'Sincronizza',
    },
    map: {
      plan: 'Mappa',
      satellite: 'Satellite',
      eco: 'Eco',
      locateMe: 'Posizione',
    },
    driver: {
      online: 'Online',
      offline: 'Offline',
      gpsLive: 'GPS live',
      earningsToday: 'Incasso oggi',
      accept: 'Accetta',
      decline: 'Rifiuta',
      arrived: 'Arrivato',
      startRide: 'Avvia corsa',
      finishRide: 'Termina corsa',
    },
    common: {
      save: 'Salva',
      cancel: 'Annulla',
      close: 'Chiudi',
      send: 'Invia',
      encryptedLabel: 'Crittografia E2E locale',
    },
  },
  ru: {
    appTagline: 'Поездки на тук-туке и управление ролями на Нуси-Бе',
    localModeBadge: 'Локальный режим',
    nav: {
      workspace: 'Кабинет',
      messages: 'Чаты',
      history: 'Поездки',
      places: 'Места',
      profile: 'Профиль',
      signOut: 'Выход',
    },
    roles: {
      passenger: 'Пассажир',
      driver: 'Водитель',
      enterprise: 'Компания',
      partner: 'Партнёр',
      admin: 'Администратор',
    },
    auth: {
      title: 'Добро пожаловать в nosyRide',
      subtitle: 'Заказ баджаджа, управление автопарком и трансферами на Нуси-Бе.',
      signInTab: 'Вход',
      signUpTab: 'Регистрация',
      fullName: 'Полное имя',
      email: 'Эл. почта',
      phone: 'Телефон',
      companyName: 'Компания / отель',
      chooseRole: 'Выберите роль',
      signInBtn: 'Войти',
      signUpBtn: 'Создать и открыть',
      quickSwitch: 'Локальные демо-аккаунты (5 ролей)',
      adminExcludedNote: 'Публичная регистрация недоступна для администраторов.',
      identifierPlaceholder: 'Эл. почта или номер телефона',
      passwordPlaceholder: 'Пароль',
      forgotPassword: 'Забыли пароль?',
      forgotPasswordHelp: 'Используйте вход через Google для безопасного доступа или введите вашу локальную почту.',
      createAccountBtn: 'Создать аккаунт',
      backToSignIn: 'Назад ко входу',
      googleSignInBtn: 'Продолжить через Google',
      logInto: 'Вход в',
      copyright: '© Copyright 2027 nosyRide. Все права защищены.',
    },
    booking: {
      whereTo: 'Куда едем?',
      pickup: 'Откуда',
      dropoff: 'Куда',
      chooseVehicle: 'Выберите транспорт',
      aiEstimateBtn: 'Оценка ИИ',
      offlineEstimateLabel: 'Офлайн-тариф',
      confirmBtn: 'Заказать',
      payment: 'Оплата',
      promoPlaceholder: 'Промокод',
      notePlaceholder: 'Комментарий',
      offlineQueueTitle: 'поездок в очереди',
      syncNow: 'Синхронизировать',
    },
    map: {
      plan: 'Карта',
      satellite: 'Спутник',
      eco: 'Эко',
      locateMe: 'Моя геопозиция',
    },
    driver: {
      online: 'На линии',
      offline: 'Не в сети',
      gpsLive: 'GPS онлайн',
      earningsToday: 'Доход за сегодня',
      accept: 'Принять',
      decline: 'Отклонить',
      arrived: 'На месте',
      startRide: 'Начать поездку',
      finishRide: 'Завершить',
    },
    common: {
      save: 'Сохранить',
      cancel: 'Отмена',
      close: 'Закрыть',
      send: 'Отправить',
      encryptedLabel: 'Локальное E2E-шифрование',
    },
  },
  zh: {
    appTagline: '诺西贝突突车出行与多角色管理平台',
    localModeBadge: '本地离线模式',
    nav: {
      workspace: '工作台',
      messages: '消息',
      history: '行程',
      places: '地点',
      profile: '我的',
      signOut: '退出',
    },
    roles: {
      passenger: '乘客',
      driver: '司机',
      enterprise: '车队企业',
      partner: '合作伙伴',
      admin: '管理员',
    },
    auth: {
      title: '欢迎使用 nosyRide',
      subtitle: '在诺西贝轻松预约突突车、管理车队或为宾客下单。',
      signInTab: '登录',
      signUpTab: '直接注册',
      fullName: '姓名',
      email: '电子邮箱',
      phone: '联系电话',
      companyName: '公司 / 酒店名称',
      chooseRole: '选择角色',
      signInBtn: '进入工作台',
      signUpBtn: '创建并进入',
      quickSwitch: '本地体验账号（全部 5 个角色）',
      adminExcludedNote: '公开注册不包含管理员角色。',
      identifierPlaceholder: '电子邮箱或手机号',
      passwordPlaceholder: '密码',
      forgotPassword: '忘记密码？',
      forgotPasswordHelp: '请使用 Google 账号安全登录，或输入您的本地注册邮箱。',
      createAccountBtn: '创建新账号',
      backToSignIn: '返回登录',
      googleSignInBtn: '使用 Google 继续',
      logInto: '登录',
      copyright: '© Copyright 2027 nosyRide. 保留所有权利。',
    },
    booking: {
      whereTo: '要去哪里？',
      pickup: '上车点',
      dropoff: '目的地',
      chooseVehicle: '选择车型',
      aiEstimateBtn: 'AI 估价',
      offlineEstimateLabel: '离线估价',
      confirmBtn: '立即叫车',
      payment: '支付方式',
      promoPlaceholder: '优惠码',
      notePlaceholder: '司机备注',
      offlineQueueTitle: '笔行程待离线同步',
      syncNow: '立即同步',
    },
    map: {
      plan: '地图',
      satellite: '卫星',
      eco: '省流',
      locateMe: '定位',
    },
    driver: {
      online: '接单中',
      offline: '休息中',
      gpsLive: '实时 GPS',
      earningsToday: '今日收入',
      accept: '接单',
      decline: '拒绝',
      arrived: '已到达',
      startRide: '开始行程',
      finishRide: '结束行程',
    },
    common: {
      save: '保存',
      cancel: '取消',
      close: '关闭',
      send: '发送',
      encryptedLabel: '本地端到端加密',
    },
  },
};

export function getLanguageMeta(code: LanguageCode): LanguageMeta {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}
