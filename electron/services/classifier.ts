// Smart Classifier v2 — Goal-aware, multi-signal scoring
// Runs BEFORE the LLM: instant decisions for known patterns

interface ClassifyResult {
  focusScore: number;
  category: 'productive' | 'neutral' | 'distraction';
  reason: string;
  confidence: number;
  source: 'rules';
}

// ── App databases ──
const PRODUCTIVE_APPS: Record<string, string> = {
  code: 'VS Code', devenv: 'Visual Studio', idea64: 'IntelliJ', webstorm64: 'WebStorm',
  pycharm64: 'PyCharm', rider64: 'Rider', sublime_text: 'Sublime Text', 'notepad++': 'Notepad++',
  WindowsTerminal: 'Terminal', powershell: 'PowerShell', cmd: 'CMD', wt: 'Terminal',
  mintty: 'Git Bash', Postman: 'Postman', GitHubDesktop: 'GitHub Desktop',
  figma: 'Figma', Notion: 'Notion', Obsidian: 'Obsidian',
  excel: 'Excel', winword: 'Word', powerpnt: 'PowerPoint', onenote: 'OneNote',
  docker: 'Docker', pgadmin4: 'pgAdmin', dbeaver: 'DBeaver',
  studio64: 'Android Studio', Xcode: 'Xcode',
};

const DISTRACTION_APPS: Record<string, string> = {
  Spotify: 'Spotify', Discord: 'Discord', Telegram: 'Telegram', WhatsApp: 'WhatsApp',
  steamwebhelper: 'Steam', EpicGamesLauncher: 'Epic Games', vlc: 'VLC',
};

const BROWSER_NAMES = ['chrome', 'msedge', 'firefox', 'brave', 'opera', 'vivaldi', 'arc'];

// ── Keyword categories for title matching ──
const PRODUCTIVE_TITLE_KEYWORDS = [
  // Code platforms
  'leetcode', 'hackerrank', 'codeforces', 'codewars', 'codepen', 'codesandbox', 'replit',
  'github.com', 'gitlab', 'bitbucket', 'stackoverflow', 'stack overflow',
  // Docs & learning
  'mdn web docs', 'developer.mozilla', 'w3schools', 'geeksforgeeks', 'tutorialspoint',
  'freecodecamp', 'coursera', 'udemy', 'pluralsight', 'khan academy', 'edx.org',
  // Dev tools
  'npm', 'pypi', 'docs.python', 'docs.rs', 'pkg.go.dev', 'maven',
  'vercel', 'netlify', 'heroku', 'railway', 'render.com',
  'aws console', 'google cloud', 'azure portal',
  'postman', 'swagger', 'graphql',
  'jira', 'trello', 'linear', 'asana', 'notion.so', 'clickup',
  // AI tools
  'chatgpt', 'claude.ai', 'gemini.google', 'copilot', 'perplexity',
  // Local dev
  'localhost', '127.0.0.1',
  // Design
  'figma.com', 'canva.com', 'dribbble',
  // Docs
  'docs.google', 'sheets.google', 'slides.google', 'office.com',
  // Tech keywords in titles
  'documentation', 'api reference', 'tutorial', 'guide', 'how to',
];

const DISTRACTION_TITLE_KEYWORDS = [
  // Social media
  'reddit.com', 'r/', 'twitter.com', 'x.com', '/status/',
  'instagram', 'facebook.com', 'tiktok', 'snapchat', 'pinterest',
  'threads.net', 'tumblr',
  // Entertainment
  'netflix', 'prime video', 'hotstar', 'disney+', 'hulu',
  'twitch.tv', 'crunchyroll',
  '9gag', 'imgur', 'buzzfeed', 'memes',
  // Shopping
  'amazon.com/s', 'amazon.com/dp', 'flipkart', 'myntra', 'ebay',
  'aliexpress', 'etsy.com',
  // News/time-wasters (can be argued, but usually distracting during focus)
  'yahoo.com', 'msn.com',
  // Gaming
  'steam store', 'epic games store', 'itch.io',
];

// ── Goal keyword extraction ──
function extractGoalKeywords(goal: string): string[] {
  const stop = new Set(['the', 'a', 'an', 'is', 'on', 'in', 'to', 'for', 'of', 'and', 'or', 'my', 'i', 'am', 'do', 'with']);
  return goal.toLowerCase().split(/\s+/).filter(w => w.length > 2 && !stop.has(w));
}

// ── Check if title relates to the user's goal ──
function titleMatchesGoal(title: string, goalKeywords: string[]): number {
  const t = title.toLowerCase();
  let matches = 0;
  for (const kw of goalKeywords) {
    if (t.includes(kw)) matches++;
  }
  if (goalKeywords.length === 0) return 0;
  return matches / goalKeywords.length; // 0 to 1
}

// ── YouTube special handling ──
function classifyYouTube(title: string, goalKeywords: string[]): ClassifyResult | null {
  const t = title.toLowerCase();
  const isWatching = /watch|shorts|▶|playing/i.test(title);
  
  // Check if the video title relates to the goal
  const goalMatch = titleMatchesGoal(title, goalKeywords);
  
  // Check for tutorial/educational content
  const isTutorial = /tutorial|course|learn|crash course|beginner|advanced|explained|how to|lecture|lesson/i.test(title);
  
  if (isTutorial || goalMatch > 0.3) {
    return {
      focusScore: 65, category: 'productive',
      reason: `YouTube tutorial related to your goal`,
      confidence: 75, source: 'rules',
    };
  }
  
  if (isWatching) {
    return {
      focusScore: 10, category: 'distraction',
      reason: 'Watching YouTube — not related to goal',
      confidence: 85, source: 'rules',
    };
  }
  
  return {
    focusScore: 30, category: 'neutral',
    reason: 'On YouTube — not clearly related to goal',
    confidence: 60, source: 'rules',
  };
}

/**
 * Smart classification with goal awareness.
 * Returns null only when completely unsure → falls through to LLM.
 */
export function classifyWithRules(
  goal: string,
  windowTitle: string,
  processName: string,
): ClassifyResult | null {
  const proc = processName.toLowerCase();
  const title = windowTitle.toLowerCase();
  const goalKws = extractGoalKeywords(goal);
  const goalMatch = titleMatchesGoal(windowTitle, goalKws);

  // 1. Known productive apps → always productive
  if (PRODUCTIVE_APPS[processName] || PRODUCTIVE_APPS[proc]) {
    const label = PRODUCTIVE_APPS[processName] || PRODUCTIVE_APPS[proc];
    const bonus = goalMatch > 0 ? 10 : 0;
    return {
      focusScore: Math.min(100, 82 + bonus),
      category: 'productive',
      reason: `Using ${label}${goalMatch > 0 ? ' — matches your goal' : ''}`,
      confidence: 90, source: 'rules',
    };
  }

  // 2. Known distraction apps
  if (DISTRACTION_APPS[processName] || DISTRACTION_APPS[proc]) {
    const label = DISTRACTION_APPS[processName] || DISTRACTION_APPS[proc];
    return {
      focusScore: 12, category: 'distraction',
      reason: `Using ${label} — not work related`,
      confidence: 85, source: 'rules',
    };
  }

  // 3. Browser → deep title analysis
  if (BROWSER_NAMES.includes(proc)) {
    // YouTube special case
    if (/youtube/i.test(title)) {
      return classifyYouTube(windowTitle, goalKws);
    }

    // Check productive title keywords
    for (const kw of PRODUCTIVE_TITLE_KEYWORDS) {
      if (title.includes(kw.toLowerCase())) {
        const bonus = goalMatch > 0 ? 10 : 0;
        return {
          focusScore: Math.min(100, 78 + bonus),
          category: 'productive',
          reason: `Browsing ${kw}${goalMatch > 0 ? ' — matches your goal' : ''}`,
          confidence: 85, source: 'rules',
        };
      }
    }

    // Check distraction title keywords
    for (const kw of DISTRACTION_TITLE_KEYWORDS) {
      if (title.includes(kw.toLowerCase())) {
        return {
          focusScore: 8, category: 'distraction',
          reason: `Browsing ${kw} — not work related`,
          confidence: 88, source: 'rules',
        };
      }
    }

    // Browser with goal keywords in title → probably productive
    if (goalMatch >= 0.4) {
      return {
        focusScore: 70, category: 'productive',
        reason: 'Browser content matches your goal keywords',
        confidence: 70, source: 'rules',
      };
    }

    // Generic browser → let LLM decide
    return null;
  }

  // 4. Window title contains goal keywords → likely productive
  if (goalMatch >= 0.4) {
    return {
      focusScore: 65, category: 'productive',
      reason: 'Activity matches your goal keywords',
      confidence: 65, source: 'rules',
    };
  }

  // 5. No rule matched → let LLM decide
  return null;
}
