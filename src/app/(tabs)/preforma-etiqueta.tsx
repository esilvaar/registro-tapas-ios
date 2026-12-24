import { SCREENS } from '../../ui/Navigation';
import { ScreenScroll } from '../../ui/ScreenLayout';
import { PreformLabelScreen } from '../../ui/screens/PreformLabelScreen';

export { ErrorBoundary } from '../../ui/ErrorScreen';

export default function PreformLabelRoute() {
  return <ScreenScroll title={SCREENS['preforma-etiqueta'].title}><PreformLabelScreen /></ScreenScroll>;
}
