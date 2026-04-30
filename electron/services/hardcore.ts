// Hardcore Mode — Blocks distracting domains by modifying Windows hosts file
// REQUIRES ADMIN PRIVILEGES to modify C:\Windows\System32\drivers\etc\hosts
import { readFile, writeFile } from 'node:fs/promises';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';

const execAsync = promisify(exec);
const HOSTS_PATH = 'C:\\Windows\\System32\\drivers\\etc\\hosts';
const MARKER_START = '# FOCUSAI-BLOCK-START';
const MARKER_END = '# FOCUSAI-BLOCK-END';

export async function blockDomains(domains: string[]): Promise<{ success: boolean; error?: string }> {
  try {
    const content = await readFile(HOSTS_PATH, 'utf-8');

    // Remove existing FocusAI blocks
    const cleaned = removeBlock(content);

    // Add new block
    const blockLines = domains.flatMap(d => [
      `127.0.0.1 ${d}`,
      `127.0.0.1 www.${d}`,
    ]);

    const newContent = `${cleaned.trimEnd()}\n\n${MARKER_START}\n${blockLines.join('\n')}\n${MARKER_END}\n`;

    // Write via PowerShell with elevated privileges
    const escaped = newContent.replace(/'/g, "''");
    await execAsync(
      `powershell -Command "Start-Process powershell -ArgumentList '-NoProfile','-Command','Set-Content -Path ''${HOSTS_PATH}'' -Value ''${escaped}'' -Encoding ASCII' -Verb RunAs -Wait"`,
      { timeout: 15000 }
    );

    // Flush DNS
    await execAsync('ipconfig /flushdns', { timeout: 5000 }).catch(() => {});

    return { success: true };
  } catch (err) {
    return { success: false, error: `Failed to modify hosts file: ${err}` };
  }
}

export async function unblockDomains(): Promise<{ success: boolean; error?: string }> {
  try {
    const content = await readFile(HOSTS_PATH, 'utf-8');
    const cleaned = removeBlock(content);

    const escaped = cleaned.replace(/'/g, "''");
    await execAsync(
      `powershell -Command "Start-Process powershell -ArgumentList '-NoProfile','-Command','Set-Content -Path ''${HOSTS_PATH}'' -Value ''${escaped}'' -Encoding ASCII' -Verb RunAs -Wait"`,
      { timeout: 15000 }
    );

    await execAsync('ipconfig /flushdns', { timeout: 5000 }).catch(() => {});

    return { success: true };
  } catch (err) {
    return { success: false, error: `Failed to restore hosts file: ${err}` };
  }
}

function removeBlock(content: string): string {
  const regex = new RegExp(`\\n*${MARKER_START}[\\s\\S]*?${MARKER_END}\\n*`, 'g');
  return content.replace(regex, '\n');
}
