import { createRoot } from 'react-dom/client';
import { registerGoogleMapsQuotaListeners } from '../shared-ui/mapsQuota';
import '../index.css';
import MobileApp from './MobileApp';

registerGoogleMapsQuotaListeners();

createRoot(document.getElementById('root')!).render(<MobileApp />);
