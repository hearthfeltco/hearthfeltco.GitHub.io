#!/usr/bin/env node
/**
 * Build static Open Graph share pages from the recipes array in index.html.
 *
 * Usage (from the repo root):
 *   node scripts/generate-share-pages.mjs
 *
 * Writes r/<id>/index.html for every recipe that is not comingSoon.
 * Re-run after adding or editing a recipe. Pages for removed ids are deleted.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const indexPath = path.join(root, 'index.html');
const outRoot = path.join(root, 'r');
const FALLBACK_IMAGE = 'https://hearthfelt.co/images/hearthfelt-share.jpg';
const SITE = 'https://hearthfelt.co';

function extractRecipesArray(html) {
  const marker = 'const recipes=[';
  const start = html.indexOf(marker);
  if (start < 0) throw new Error('Could not find `const recipes=[` in index.html');
  let depth = 0;
  let quote = null;
  let escape = false;
  for (let i = start + marker.length - 1; i < html.length; i++) {
    const c = html[i];
    if (quote) {
      if (escape) {
        escape = false;
        continue;
      }
      if (c === '\\') {
        escape = true;
        continue;
      }
      if (c === quote) quote = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      quote = c;
      continue;
    }
    if (c === '/' && html[i + 1] === '/') {
      i = html.indexOf('\n', i);
      if (i < 0) break;
      continue;
    }
    if (c === '[') depth++;
    else if (c === ']') {
      depth--;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  throw new Error('Recipes array in index.html is unterminated');
}

function loadRecipes(html) {
  const source = extractRecipesArray(html);
  const recipes = new Function(`${source}; return recipes;`)();
  if (!Array.isArray(recipes)) throw new Error('Parsed recipes value is not an array');
  return recipes;
}

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function imageUrl(recipe) {
  const photo = typeof recipe.photo === 'string' ? recipe.photo.trim() : '';
  if (!photo) return FALLBACK_IMAGE;
  if (photo.includes('..') || photo.includes('\\') || /^[a-z]+:/i.test(photo)) {
    throw new Error(`Unsafe photo path on ${recipe.id}: ${photo}`);
  }
  return `${SITE}/${photo.replace(/^\/+/, '')}`;
}

function pageHtml(recipe) {
  const title = recipe.title;
  const desc = recipe.desc || '';
  const image = imageUrl(recipe);
  const id = recipe.id;
  const pageUrl = `${SITE}/r/${id}/`;
  const hashUrl = `/#${id}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)} — Hearthfelt</title>
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Hearthfelt">
<meta property="og:url" content="${esc(pageUrl)}">
<meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(image)}">
<script>location.replace('${esc(hashUrl)}');</script>
<noscript><meta http-equiv="refresh" content="0; url=${esc(hashUrl)}"></noscript>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f7f0e6;font-family:Georgia,serif;">
<p><a href="${esc(hashUrl)}" style="color:#5c3d1e;">${esc(title)}</a></p>
</body>
</html>
`;
}

function main() {
  const html = fs.readFileSync(indexPath, 'utf8');
  const recipes = loadRecipes(html);
  const shareable = recipes.filter((recipe) => recipe && recipe.comingSoon !== true);
  const ids = new Set();

  fs.mkdirSync(outRoot, { recursive: true });

  for (const recipe of shareable) {
    if (typeof recipe.id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(recipe.id)) {
      throw new Error(`Recipe id is not a safe path segment: ${JSON.stringify(recipe.id)}`);
    }
    if (ids.has(recipe.id)) throw new Error(`Duplicate recipe id: ${recipe.id}`);
    if (typeof recipe.title !== 'string' || !recipe.title.trim()) {
      throw new Error(`Recipe ${recipe.id} is missing a title`);
    }
    ids.add(recipe.id);
    const dir = path.join(outRoot, recipe.id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), pageHtml(recipe));
  }

  for (const entry of fs.readdirSync(outRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (!ids.has(entry.name)) fs.rmSync(path.join(outRoot, entry.name), { recursive: true, force: true });
  }

  const withPhoto = shareable.filter((recipe) => typeof recipe.photo === 'string' && recipe.photo.trim()).length;
  console.log(`Wrote ${ids.size} share pages to r/ (${withPhoto} with a recipe photo, ${ids.size - withPhoto} using the branded fallback).`);
}

main();
