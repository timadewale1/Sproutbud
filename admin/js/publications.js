// admin/js/publications.js
function whenDbReady(cb){ const t = setInterval(()=>{ if(window.db){ clearInterval(t); cb(); } }, 150); }

whenDbReady(()=>{
  const form = document.getElementById('publication-form');
  const listEl = document.getElementById('publications-list');
  const status = document.getElementById('pub-status');

  function escapeHtml(value){
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    })[char]);
  }

  function slugify(value){
    return String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  async function createCoverFromPdf(file){
    if(!window.pdfjsLib){
      throw new Error('PDF cover generator is unavailable');
    }

    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';

    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    const page = await pdf.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const scale = Math.min(1.5, 1200 / baseViewport.width);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);

    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
    const blob = await new Promise((resolve, reject)=>{
      canvas.toBlob(result => result ? resolve(result) : reject(new Error('Could not create cover image')), 'image/png');
    });

    return new File([blob], `${file.name.replace(/\.pdf$/i, '')}-cover.png`, { type: 'image/png' });
  }

  async function loadPubs(){
    listEl.innerHTML = 'Loading...';
    try{
      const snap = await db.collection('publications').get();
      const docs = snap.docs.sort((a,b)=>{
        const aTime = a.data().createdAt?.toMillis?.() || 0;
        const bTime = b.data().createdAt?.toMillis?.() || 0;
        return bTime - aTime;
      });
      listEl.innerHTML = '';
      docs.forEach(doc=>{
        const d = doc.data();
        const row = document.createElement('div'); row.className='p-3 border rounded';
        const publicationSlug = d.slug || slugify(d.title);
        const readerUrl = d.fileUrl && publicationSlug
          ? `/read-pdf.html?publication=${encodeURIComponent(publicationSlug)}`
          : '#';
        const cover = d.coverUrl
          ? `<img src="${escapeHtml(d.coverUrl)}" alt="" style="width:48px;height:60px;object-fit:contain;border-radius:6px;background:#f3f4f6;">`
          : `<span style="width:48px;height:60px;display:flex;align-items:center;justify-content:center;border-radius:6px;background:#f3f4f6;">PDF</span>`;
        const readAction = d.fileUrl
          ? `<a class="btn btn-outline" href="${escapeHtml(readerUrl)}" target="_blank">Read</a>`
          : '<span class="text-sm text-gray-500">PDF unavailable</span>';
        row.innerHTML = `<div class="flex justify-between items-center gap-3"><div class="flex items-center gap-3">${cover}<div><div class="font-semibold">${escapeHtml(d.title||'Untitled')}</div><div class="text-sm text-gray-600">${escapeHtml(d.authorName||'')} • ${escapeHtml(d.year||'')} • ${escapeHtml(d.type||'')}</div><div class="text-sm text-green-600">${d.fileUrl ? 'PDF uploaded' : 'PDF unavailable'}</div></div></div><div class="flex gap-2">${readAction}<button class="btn btn-outline" data-id="${escapeHtml(doc.id)}" data-act="delete">Delete</button></div></div>`;
        listEl.appendChild(row);
      });
      if(listEl.innerHTML==='') listEl.innerHTML = '<div class="text-gray-600">No publications yet.</div>';
    }catch(e){ listEl.innerHTML = '<div class="text-red-600">Failed to load publications: '+e.message+'</div>'; }
  }

  if(form){
    form.addEventListener('submit', async (e)=>{
      e.preventDefault();
      const title = document.getElementById('pub-title').value.trim();
      const year = document.getElementById('pub-year').value.trim();
      const type = document.getElementById('pub-type').value.trim();
      const authorName = document.getElementById('pub-author').value.trim();
      const fileInput = document.getElementById('pub-file');
      if(!title){ status.textContent = 'Title required'; return; }
      if(!authorName){ status.textContent = 'Author name required'; return; }
      status.textContent = 'Uploading...';
      try{
        const owner = (auth && auth.currentUser) ? { uid: auth.currentUser.uid, email: auth.currentUser.email } : null;
        const meta = { title, year, type, owner, authorName, slug: slugify(title) };
        if(fileInput && fileInput.files && fileInput.files[0]){
          const pdf = fileInput.files[0];
          const cover = await createCoverFromPdf(pdf);
          const coverPath = `publications/covers/${Date.now()}_${cover.name}`;
          meta.coverUrl = await uploadFile(coverPath, cover, ()=>{});
          meta.coverPath = coverPath;
          const r = await uploadPublicationFile(pdf, ()=>{});
          meta.fileUrl = r.url; meta.filePath = r.path;
        }
        const id = await createPublication(meta);
        status.textContent = 'Uploaded — '+id;
        form.reset();
        await loadPubs();
        setTimeout(()=> status.textContent='',1500);
      }catch(err){ status.textContent = 'Error: '+(err.message||err); }
    });
  }

  listEl.addEventListener('click', async (e)=>{
    const btn = e.target.closest('button'); if(!btn) return; const id = btn.getAttribute('data-id'); const act = btn.getAttribute('data-act');
    if(act==='delete'){
      if(!confirm('Delete publication?')) return;
      try{ await db.collection('publications').doc(id).delete(); loadPubs(); }catch(e){ alert('Delete failed: '+e.message); }
    }
  });

  loadPubs();
});
