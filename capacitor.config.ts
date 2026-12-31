/**
 * Configuration prête pour l'ajout ultérieur de Capacitor (Android / iOS).
 * Pour activer le build natif plus tard :
 *   1. npm install @capacitor/core @capacitor/cli
 *   2. npm install @capacitor/android @capacitor/ios
 *   3. npm run build && npx cap add android && npx cap add ios
 *   4. npx cap sync
 */
const capacitorConfig = {
  appId: 'mg.nosyride.app',
  appName: 'nosyRide',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#FFFFFF',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#FFFFFF',
    },
  },
};

export default capacitorConfig;
