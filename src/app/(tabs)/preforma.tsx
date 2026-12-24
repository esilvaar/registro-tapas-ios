import { SCREENS } from '../../ui/Navigation';
import { ScreenScroll } from '../../ui/ScreenLayout';
import { PreformScreen } from '../../ui/screens/PreformScreen';

export { ErrorBoundary } from '../../ui/ErrorScreen';

export default function PreformRoute() {
  return <ScreenScroll title={SCREENS.preforma.title}><PreformScreen /></ScreenScroll>;
}
