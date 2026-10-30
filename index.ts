import { registerRootComponent } from 'expo';
import App from './src/App';

// registerRootComponent 调用 AppRegistry.registerComponent('main', () => App)
// 并确保在 Expo Go / 原生构建中都能正确初始化。
registerRootComponent(App);
