import { useLocation } from 'react-router-dom';

export function LocationProbe() {
  const location = useLocation();
  const state = location.state as { returnTo?: string } | null;
  return (
    <div data-testid="location">
      {`${location.pathname}${location.search}`}
      {state?.returnTo ? ` returnTo=${state.returnTo}` : ''}
    </div>
  );
}

