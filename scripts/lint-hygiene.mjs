import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const ROOT = process.cwd();
const TARGET_DIR = join(ROOT, 'packages');

const FORBIDDEN_PATTERNS = [
  { regex: /172\.16\.8\.126/, label: 'Hardcoded private LAN IP 172.16.8.126' },
  { regex: /localhost:800[12]/, label: 'Legacy split-channel localhost:8001/8002 URL' },
  { regex: /\/inject\/(delay|dropout|crowd)/, label: 'Deprecated /inject/* endpoint' },
  { regex: /EXPO_PUBLIC_ADMIN_TOKEN/, label: 'Publicly bundled operator admin token (must not use EXPO_PUBLIC_*)' },
];

const findings = [];

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist' || entry === '.expo' || entry === '__tests__') {
      continue;
    }
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full);
    } else if (['.ts', '.tsx', '.js', '.jsx'].includes(extname(full))) {
      const content = readFileSync(full, 'utf8');
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        for (const rule of FORBIDDEN_PATTERNS) {
          if (rule.regex.test(line)) {
            findings.push(`${full.replace(ROOT + '\\', '')}:${idx + 1}: ${rule.label}`);
          }
        }
      });
    }
  }
}

walk(TARGET_DIR);

if (findings.length > 0) {
  console.error('Lint hygiene check FAILED:');
  for (const f of findings) console.error(`  - ${f}`);
  process.exit(1);
}

console.log('Lint hygiene check PASSED (0 forbidden IPs, legacy URLs, or deprecated endpoints).');
