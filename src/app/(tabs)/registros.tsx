import { RecordsScreen } from '../../ui/screens/RecordsScreen';

export { ErrorBoundary } from '../../ui/ErrorScreen';

/** Registros builds its own virtualized list (FlatList) instead of the common scroll. */
export default function RecordsRoute() {
  return <RecordsScreen />;
}
