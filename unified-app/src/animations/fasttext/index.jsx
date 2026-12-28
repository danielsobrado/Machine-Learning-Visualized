import React, { useState, Suspense, lazy } from 'react';
import { Home, Puzzle, Zap, Target, GitCompare, Code, Dumbbell } from 'lucide-react';

// Lazy load panels
const IntroPanel = lazy(() => import('./IntroPanel'));
const SubwordPanel = lazy(() => import('./SubwordPanel'));
const NGramPanel = lazy(() => import('./NGramPanel'));
const OOVPanel = lazy(() => import('./OOVPanel'));
const ComparisonPanel = lazy(() => import('./ComparisonPanel'));
const CodePanel = lazy(() => import('./CodePanel'));
const PracticePanel = lazy(() => import('./PracticePanel'));
const FastTextAuditLab = lazy(() => import('./FastTextAuditLab'));

// Tab configuration
const tabs = [
    { id: 'intro', label: '1. Introduction', icon: Home, color: 'from-purple-500 to-pink-500' },
    { id: 'subword', label: '2. Subword Embeddings', icon: Puzzle, color: 'from-blue-500 to-cyan-500' },
    { id: 'ngram', label: '3. N-gram Vectors', icon: Zap, color: 'from-green-500 to-emerald-500' },
    { id: 'oov', label: '4. OOV Handling', icon: Target, color: 'from-amber-500 to-orange-500' },
    { id: 'comparison', label: '5. Comparison', icon: GitCompare, color: 'from-indigo-500 to-violet-500' },
    { id: 'code', label: '6. Code', icon: Code, color: 'from-cyan-500 to-teal-500' },
    { id: 'practice', label: '7. Practice', icon: Dumbbell, color: 'from-rose-500 to-red-500' },
];

// Loading fallback
function LoadingPanel() {
    return (
        <div className="flex items-center justify-center p-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
        </div>
    );
}

export default function FastTextAnimation() {
    const [activeTab, setActiveTab] = useState('intro');

    const renderPanel = () => {
        switch (activeTab) {
            case 'intro':
                return <Suspense fallback={<LoadingPanel />}><IntroPanel /></Suspense>;
            case 'subword':
                return <Suspense fallback={<LoadingPanel />}><SubwordPanel /></Suspense>;
            case 'ngram':
                return <Suspense fallback={<LoadingPanel />}><NGramPanel /></Suspense>;
            case 'oov':
                return <Suspense fallback={<LoadingPanel />}><OOVPanel /></Suspense>;
            case 'comparison':
                return <Suspense fallback={<LoadingPanel />}><ComparisonPanel /></Suspense>;
            case 'code':
                return <Suspense fallback={<LoadingPanel />}><CodePanel /></Suspense>;
            case 'practice':
                return <Suspense fallback={<LoadingPanel />}><PracticePanel /></Suspense>;
            default:
                return <Suspense fallback={<LoadingPanel />}><IntroPanel /></Suspense>;
        }
    };

    return (
        <div className="flex flex-col h-full">
            {/* Navigation Tabs */}
            <nav className="bg-white/50 backdrop-blur-sm border-b border-slate-200 sticky top-0 z-10">
                <div className="px-4 overflow-x-auto">
                    <div className="flex space-x-1 py-2">
                        {tabs.map((tab) => (
                            <button
                                key={tab.id}
                                onClick={() => setActiveTab(tab.id)}
                                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all whitespace-nowrap ${
                                    activeTab === tab.id
                                        ? `bg-gradient-to-r ${tab.color} text-white shadow-lg scale-105`
                                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                                }`}
                            >
                                <tab.icon size={18} />
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>
            </nav>

            {/* Panel Content */}
            <div className="flex-1 overflow-auto">
                {renderPanel()}
                <Suspense fallback={<LoadingPanel />}><FastTextAuditLab /></Suspense>
            </div>
        </div>
    );
}
