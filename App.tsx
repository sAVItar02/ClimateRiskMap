
import React, { useState } from 'react';
import { Link, Route, Routes } from 'react-router';
import Dashboard from './components/Dashboard';

const App: React.FC = () => {

  return (
    <div className="min-h-screen pb-20 bg-slate-900">
      <nav className="bg-slate-800/95 border-b border-slate-700 text-emerald-400 p-4 sticky top-0 z-50 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="flex items-center space-x-2">
            <img src="/favicon.svg" alt="AgShield" className="w-8 h-8" />
            <span className="text-xl font-bold tracking-tight text-white">AgShield</span>
          </div>
          <div>
            <ul className="flex items-center space-x-4 text-slate-300 text-sm font-medium">
              <li><Link to="/" className="hover:text-emerald-400 transition-colors hover:underline">Dashboard</Link></li>
              <li><a href="https://climate-hackathon-deploy.vercel.app/" target="_blank" className="hover:text-emerald-400 transition-colors hover:underline">Video Generator</a></li>
            </ul>
          </div>
        </div>
      </nav>
      <Routes>
        <Route path="/" element={<Dashboard />} />
      </Routes>
    </div>
  );
};

export default App;
