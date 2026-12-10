import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import Login from './components/Login';
import './index.css';
import './qa/qa.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Login>
      <App />
    </Login>
  </React.StrictMode>,
);
