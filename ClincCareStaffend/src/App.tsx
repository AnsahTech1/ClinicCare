/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AppShell } from './components/AppShell';
import { AuthProvider } from './context/AuthContext';
import { RoleRouter } from './router/RoleRouter';

export default function App() {
  return (
    <AuthProvider>
      <AppShell>
        <RoleRouter />
      </AppShell>
    </AuthProvider>
  );
}
