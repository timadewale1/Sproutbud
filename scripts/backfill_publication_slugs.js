/**
 * Adds a unique slug to existing publication documents that do not have one.
 *
 * Usage:
 *   node scripts/backfill_publication_slugs.js
 */

const fs = require('fs');
const path = require('path');
const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function main() {
  const serviceAccountPath = path.join(__dirname, '..', 'serviceAccount.json');
  if (!fs.existsSync(serviceAccountPath)) {
    throw new Error('Missing serviceAccount.json at the repository root');
  }

  const serviceAccount = require(serviceAccountPath);
  initializeApp({ credential: cert(serviceAccount) });
  const db = getFirestore();
  const snapshot = await db.collection('publications').get();
  const usedSlugs = new Set();
  const missingSlugDocs = [];

  snapshot.docs.forEach(doc => {
    const data = doc.data();
    if (data.slug) {
      usedSlugs.add(data.slug);
    } else {
      missingSlugDocs.push({ doc, data });
    }
  });

  for (const { doc, data } of missingSlugDocs) {
    const baseSlug = slugify(data.title || data.fileName || doc.id);
    let slug = baseSlug || doc.id;
    let suffix = 2;

    while (usedSlugs.has(slug)) {
      slug = `${baseSlug || doc.id}-${suffix}`;
      suffix += 1;
    }

    await doc.ref.update({ slug });
    usedSlugs.add(slug);
    console.log(`Updated ${doc.id}: ${slug}`);
  }

  console.log(`Backfilled ${missingSlugDocs.length} publication(s).`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
