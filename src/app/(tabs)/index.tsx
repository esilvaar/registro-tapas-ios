import { useSyncExternalStore } from 'react';
import { readerBridge } from '../../reader/readerBridge';
import { useOperator } from '../../ui/AppContext';
import { AppButton, StatusLine } from '../../ui/components/controls';
import { HomeMenu } from '../../ui/Navigation';
import { ScreenScroll } from '../../ui/ScreenLayout';

export { ErrorBoundary } from '../../ui/ErrorScreen';

/** Status on Inicio while the reader prepares. Reading and saving work offline; only Registros needs the connection. */
function ReaderStatus() {
  const state = useSyncExternalStore(readerBridge.subscribe, readerBridge.getState);
  if (state.kind === 'failed') {
    return (
      <>
        <StatusLine text={state.message} isError />
        <AppButton title="Reintentar" onPress={() => readerBridge.retry()} style={{ marginBottom: 12 }} />
      </>
    );
  }
  return <StatusLine text={state.kind === 'loading' ? 'Preparando el lector…' : 'Listo. Toca Envasado y Tapado para reconocer una etiqueta.'} isError={false} />;
}

export default function HomeRoute() {
  const { operator } = useOperator();
  const greeting = operator.trim() ? `Hola, ${operator.trim().split(' ')[0]}` : 'Bienvenido';
  return (
    <ScreenScroll title={greeting}>
      <ReaderStatus />
      <HomeMenu />
    </ScreenScroll>
  );
}
