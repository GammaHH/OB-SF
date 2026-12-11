const fs = require('node:fs');
const path = require('node:path');
const { formalBIOIndex } = require('./formal-bio-index.cjs');
const { previewRoots } = require('./bio-preview-paths.cjs');
const { parseFrontmatter } = require('../../BIO 相關模組/MC解析器模塊/bio/bio_scanner');

function collectBIODocuments(vault, scope = 'formal') {
    if (!['formal', 'preview', 'all'].includes(scope)) throw new Error('--scope 須為 formal、preview 或 all');
    const documents = [];
    if (scope !== 'preview') {
        const mapping = fs.readFileSync(path.join(vault, 'Recipe Mapping Draft.md'), 'utf8');
        documents.push(...formalBIOIndex(vault, mapping, { reportReadErrors: true }).documents
            .map(document => ({ ...document, scope: 'formal' })));
    }
    function scanPreview(relative) {
        const absolute = path.join(vault, relative);
        try {
            const info = fs.lstatSync(absolute, { throwIfNoEntry: false });
            if (!info) return;
            if (info.isSymbolicLink()) throw new Error('略過符號連結');
            if (info.isDirectory()) {
                for (const name of fs.readdirSync(absolute)) scanPreview(relative + '/' + name);
            } else if (info.isFile() && /\.md$/i.test(relative)) {
                const text = fs.readFileSync(absolute, 'utf8');
                documents.push({ path: relative, text, frontmatter: parseFrontmatter(text), scope: 'preview' });
            }
        } catch (error) { documents.push({ path: relative, cacheReady: false, readError: error.message, scope: 'preview' }); }
    }
    if (scope !== 'formal') for (const relative of previewRoots) scanPreview(relative);
    return documents;
}

function listAssets(vault) {
    const assets = [];
    (function visit(folder) {
        for (const entry of fs.readdirSync(path.join(vault, folder), { withFileTypes: true })) {
            if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
            const relative = folder ? folder + '/' + entry.name : entry.name;
            if (entry.isDirectory()) visit(relative);
            else if (/\.(?:png|jpe?g|gif|webp|svg)$/i.test(entry.name)) assets.push(relative);
        }
    })('');
    return assets;
}

module.exports = { collectBIODocuments, listAssets };
