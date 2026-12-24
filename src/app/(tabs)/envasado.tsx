import { SCREENS } from '../../ui/Navigation';
import { ScreenScroll } from '../../ui/ScreenLayout';
import { PackagingScreen } from '../../ui/screens/PackagingScreen';

export { ErrorBoundary } from '../../ui/ErrorScreen';

export default function PackagingRoute() {
  return <ScreenScroll title={SCREENS.envasado.title}><PackagingScreen /></ScreenScroll>;
}
