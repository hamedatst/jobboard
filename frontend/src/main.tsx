import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConnectionStatus } from './ConnectionStatus';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <header><span className="wordmark">JobBoard</span></header>
    <main><ConnectionStatus /></main>
  </StrictMode>,
);
