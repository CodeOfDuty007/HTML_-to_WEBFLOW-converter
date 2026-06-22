import React, { useState, useEffect, useRef } from 'react';

declare const webflow: any;

function App() {
  const [htmlInput, setHtmlInput] = useState('');
  const [status, setStatus] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedConfig, setCopiedConfig] = useState(false);
  
  const timeoutRef1 = useRef<NodeJS.Timeout | null>(null);
  const timeoutRef2 = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef1.current) clearTimeout(timeoutRef1.current);
      if (timeoutRef2.current) clearTimeout(timeoutRef2.current);
    };
  }, []);

  // --- 1. THE AI PAYLOADS ---
  const aiPrompt = `I am building a layout for Webflow. You must strictly use the attached tailwind.config.js file to output Desktop-First Tailwind CSS. Base classes apply to Desktop. Use 'lg:' for Tablet, 'md:' for Mobile Landscape, and 'sm:' for Mobile Portrait. Do not use min-width breakpoints. Ensure all mobile grids are explicitly collapsed (e.g., md:grid-cols-1).`;

  const tailwindConfigFile = `/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    screens: {
      'lg': { 'max': '991px' },
      'md': { 'max': '767px' },
      'sm': { 'max': '479px' },
    }
  }
}`;

  const handleCopyPrompt = () => {
    navigator.clipboard.writeText(aiPrompt);
    setCopiedPrompt(true);
    if (timeoutRef1.current) clearTimeout(timeoutRef1.current);
    timeoutRef1.current = setTimeout(() => setCopiedPrompt(false), 2000);
  };

  const handleCopyConfig = () => {
    navigator.clipboard.writeText(tailwindConfigFile);
    setCopiedConfig(true);
    if (timeoutRef2.current) clearTimeout(timeoutRef2.current);
    timeoutRef2.current = setTimeout(() => setCopiedConfig(false), 2000);
  };

  // --- 2. UNIVERSAL CSS PARSER ---
  const extractAndParseCSS = (htmlString: string) => {
    const cssVars: { [key: string]: string } = {};
    const varRegex = /--([a-zA-Z0-9_-]+)\s*:\s*([^;}]+)/g;
    let varMatch;
    while ((varMatch = varRegex.exec(htmlString)) !== null) cssVars[varMatch[1]] = varMatch[2].trim();

    const tailwindColors: { [key: string]: string } = {};
    const twRegex = /"([a-zA-Z0-9-]+)"\s*:\s*"(#[0-9a-fA-F]{3,8})"/g;
    let twMatch;
    while ((twMatch = twRegex.exec(htmlString)) !== null) tailwindColors[twMatch[1]] = twMatch[2];

    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlString, 'text/html');
    const styleTags = doc.getElementsByTagName('style');
    let rawCSS = '';
    for (let i = 0; i < styleTags.length; i++) rawCSS += styleTags[i].innerHTML + '\n';

    const responsiveBlocks: any = { main: {}, medium: {}, small: {}, tiny: {} };
    const UNSUPPORTED = ['animation', 'animation-play-state', 'transition', 'transition-delay', 'will-change', 'content', 'pointer-events'];

    const parseProps = (rulesStr: string) => {
      const props: any = {};
      rulesStr.split(';').forEach(rule => {
        const parts = rule.split(':');
        if (parts.length >= 2) {
          const key = parts[0].trim();
          let val = parts.slice(1).join(':').trim();
          if (UNSUPPORTED.includes(key)) return;
          if (val.includes('var(--')) val = val.replace(/var\(--([a-zA-Z0-9_-]+)\)/g, (m, v) => cssVars[v] || m);
          if (key === 'opacity' && parseFloat(val) === 0) val = '1';
          if (key === 'transform' && val.includes('translate')) return;
          if (key && val) props[key] = val;
        }
      });
      return props;
    };

    const mediaRegex = /@media\s*\(\s*(max-width|min-width)\s*:\s*(\d+)px\s*\)\s*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g;
    let mediaMatch;
    while ((mediaMatch = mediaRegex.exec(rawCSS)) !== null) {
      const type = mediaMatch[1];
      const width = parseInt(mediaMatch[2], 10);
      const innerCSS = mediaMatch[3];
      
      let bp = 'main';
      if (type === 'max-width') {
        if (width <= 991) bp = 'medium';
        if (width <= 768) bp = 'small';
        if (width <= 480) bp = 'tiny';
      } else {
        if (width >= 640) bp = 'small';
        if (width >= 768) bp = 'medium';
        if (width >= 1024) bp = 'main';
      }

      const blockRegex = /([^{]+)\{([^}]+)\}/g;
      let blockMatch;
      while ((blockMatch = blockRegex.exec(innerCSS)) !== null) {
        const selectors = blockMatch[1].split(',').map(s => s.trim());
        const props = parseProps(blockMatch[2]);
        selectors.forEach(sel => {
          if (!sel.includes(' ') && !sel.includes(':') && !sel.includes('*')) {
            const cleanSel = sel.replace('.', '');
            if (!responsiveBlocks[bp][cleanSel]) responsiveBlocks[bp][cleanSel] = {};
            Object.assign(responsiveBlocks[bp][cleanSel], props);
          }
        });
      }
    }

    let cleanCSS = rawCSS.replace(mediaRegex, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const blockRegex = /([^{]+)\{([^}]+)\}/g;
    let match;
    while ((match = blockRegex.exec(cleanCSS)) !== null) {
      const selectors = match[1].split(',').map(s => s.trim());
      const props = parseProps(match[2]);
      selectors.forEach(sel => {
        if (!sel.includes(' ') && !sel.includes(':') && !sel.includes('*')) {
          const cleanSel = sel.replace('.', '');
          if (!responsiveBlocks.main[cleanSel]) responsiveBlocks.main[cleanSel] = {};
          Object.assign(responsiveBlocks.main[cleanSel], props);
        }
      });
    }

    return { responsiveBlocks, tailwindColors };
  };

  // --- 3. TAILWIND OMNI-TRANSLATOR (AGGRESSIVE ELONGATION GUARDS) ---
  const getLayoutStyles = (className: string) => {
    // AGGRESSIVE RESET: Forces all mapped elements to safely contain their padding/borders
    const styles: any = { 'box-sizing': 'border-box' }; 

    if (className === 'flex') { styles['display'] = 'flex'; styles['max-width'] = '100%'; }
    if (className === 'flex-col') styles['flex-direction'] = 'column';
    if (className === 'flex-row') styles['flex-direction'] = 'row';
    if (className === 'flex-wrap') styles['flex-wrap'] = 'wrap';
    if (className === 'items-center') styles['align-items'] = 'center';
    if (className === 'justify-center') styles['justify-content'] = 'center';
    if (className === 'justify-between') styles['justify-content'] = 'space-between';
    
    // Grid Elongation Guards
    if (className === 'grid') { styles['display'] = 'grid'; styles['width'] = '100%'; styles['max-width'] = '100%'; }
    if (className === 'grid-cols-1') styles['grid-template-columns'] = '1fr';
    if (className === 'grid-cols-2') styles['grid-template-columns'] = '1fr 1fr';
    if (className === 'grid-cols-3') styles['grid-template-columns'] = '1fr 1fr 1fr';

    if (className === 'w-full') { styles['width'] = '100%'; styles['max-width'] = '100%'; }
    if (className === 'h-full') styles['height'] = '100%';
    const wArbitrary = className.match(/^w-\[(.+)\]$/); if (wArbitrary) styles['width'] = wArbitrary[1];
    
    if (className === 'relative') styles['position'] = 'relative';
    if (className === 'absolute') styles['position'] = 'absolute';
    if (className === 'fixed') styles['position'] = 'fixed';
    
    // Overflow Guards
    if (className === 'overflow-hidden') { styles['overflow'] = 'hidden'; styles['max-width'] = '100%'; }
    if (className === 'overflow-x-hidden') { styles['overflow-x'] = 'hidden'; styles['max-width'] = '100%'; }
    
    if (className === 'text-center') styles['text-align'] = 'center';
    if (className === 'uppercase') styles['text-transform'] = 'uppercase';

    const pMatch = className.match(/^p-(\d+)$/); if (pMatch) styles['padding'] = `${parseInt(pMatch[1], 10) * 4}px`;
    const pxMatch = className.match(/^px-(\d+)$/); if (pxMatch) { styles['padding-left'] = `${parseInt(pxMatch[1], 10) * 4}px`; styles['padding-right'] = `${parseInt(pxMatch[1], 10) * 4}px`; }
    const pyMatch = className.match(/^py-(\d+)$/); if (pyMatch) { styles['padding-top'] = `${parseInt(pyMatch[1], 10) * 4}px`; styles['padding-bottom'] = `${parseInt(pyMatch[1], 10) * 4}px`; }
    const gapMatch = className.match(/^gap-(\d+)$/); if (gapMatch) styles['gap'] = `${parseInt(gapMatch[1], 10) * 4}px`;
    if (className === 'mx-auto') { styles['margin-left'] = 'auto'; styles['margin-right'] = 'auto'; }

    return styles;
  };

  // --- 4. ZAHID'S NATIVE COMPONENT SANITIZER ---
  const parseHTMLToAST = (htmlString: string) => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlString, 'text/html');

    const buildAST = (node: ChildNode): any => {
      if (node.nodeType === 3) {
        const text = node.textContent?.replace(/\s+/g, ' ').trim(); 
        return text ? { type: 'text', content: text } : null;
      }
      if (node.nodeType === 1) {
        const elementNode = node as HTMLElement;
        const tag = elementNode.tagName.toLowerCase();

        const FORBIDDEN_TAGS = ['script', 'style', 'svg', 'path', 'circle', 'rect', 'polyline', 'polygon', 'g', 'defs', 'use', 'line', 'iframe'];
        if (FORBIDDEN_TAGS.includes(tag)) return null; 

        const attributes: { [key: string]: string } = {};
        for (let i = 0; i < elementNode.attributes.length; i++) {
          if (elementNode.attributes[i].name !== 'class') {
            attributes[elementNode.attributes[i].name] = elementNode.attributes[i].value;
          }
        }

        const element = { type: 'element', tag: tag, classes: Array.from(elementNode.classList), attributes: attributes, children: [] as any[] };

        elementNode.childNodes.forEach(child => {
          const childAST = buildAST(child);
          if (childAST) element.children.push(childAST);
        });

        if (tag === 'div' && element.children.length === 0 && element.classes.length === 0 && Object.keys(attributes).length === 0) return null;
        return element;
      }
      return null;
    };

    const rootAST: any[] = [];
    doc.body.childNodes.forEach(child => {
      const childAST = buildAST(child);
      if (childAST) rootAST.push(childAST);
    });

    return rootAST;
  };

  const getNativePreset = (tag: string) => {
    const t = tag.toLowerCase();
    if (t === 'section') return webflow.elementPresets.Section || webflow.elementPresets.DOM;
    if (t === 'p') return webflow.elementPresets.Paragraph || webflow.elementPresets.DOM;
    if (t === 'a') return webflow.elementPresets.LinkBlock || webflow.elementPresets.DOM;
    if (t === 'img') return webflow.elementPresets.Image || webflow.elementPresets.DOM;
    if (['h1','h2','h3','h4','h5','h6'].includes(t)) return webflow.elementPresets.Heading || webflow.elementPresets.DOM;
    return webflow.elementPresets.DOM;
  };

  // --- 5. DROPZONE & EXECUTION ---
  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(false); };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) { setHtmlInput(event.target.result as string); setStatus(`[ LOADED ] ${file.name}`); }
      };
      reader.readAsText(file);
    }
  };

  const handleConvert = async () => {
    if (!htmlInput.trim()) return setStatus('Please paste or drop HTML.');

    try {
      setStatus('Fetching Breakpoint API...');
      let bpObjs: any = {};
      try {
          bpObjs.main = await webflow.getDefaultBreakpoint();
          bpObjs.medium = await webflow.getBreakpoint('medium');
          bpObjs.small = await webflow.getBreakpoint('small');
          bpObjs.tiny = await webflow.getBreakpoint('tiny');
      } catch (err) { console.warn('Missing APIs, using fallback.'); }

      const { responsiveBlocks, tailwindColors } = extractAndParseCSS(htmlInput);
      const ast = parseHTMLToAST(htmlInput);
      const selectedElement = await webflow.getSelectedElement();
      if (!selectedElement) return setStatus('Error: Click on the Body canvas first.');

      setStatus('Mapping Layout with Elongation Guards...');

      const styleCache: { [key: string]: any } = {};
      let continuousId = 0;

      const constructTree = async (node: any, builderNode: any) => {
        if (builderNode.setTag && node.tag !== 'img' && node.tag !== 'a' && !['h1','h2','h3','h4','h5','h6','p'].includes(node.tag)) {
            builderNode.setTag(node.tag);
        }

        let inlineBgImage = '';
        if (node.attributes) {
          for (const [key, value] of Object.entries(node.attributes)) {
             let safeValue = value as string;
             if (safeValue.includes('http://')) safeValue = safeValue.replace('http://', 'https://');
             if (key !== 'style' && key !== 'class') builderNode.setAttribute(key, safeValue);
             if (key === 'style') { 
               const bgMatch = safeValue.match(/background-image:\s*(url\([^)]+\))/); 
               if (bgMatch) inlineBgImage = bgMatch[1]; 
             }
          }
        }

        let webflowStyles = [];
        
        if (responsiveBlocks.main[node.tag] && Object.keys(responsiveBlocks.main[node.tag]).length > 0) {
            const cacheKey = `custom-${node.tag}`;
            let tagStyle = styleCache[cacheKey];
            if (!tagStyle) {
                try { tagStyle = await webflow.getStyleByName(cacheKey); } catch(e) {}
                if (!tagStyle) {
                    try {
                      tagStyle = await webflow.createStyle(cacheKey);
                      for (const bpName of ['main', 'medium', 'small', 'tiny']) {
                          const props = responsiveBlocks[bpName][node.tag] || {};
                          for (const [k, v] of Object.entries(props)) {
                              if (bpObjs[bpName]) await tagStyle.setProperty(k, v as string, { breakpoint: bpObjs[bpName] });
                              else await tagStyle.setProperty(k, v as string);
                          }
                      }
                    } catch(err) {}
                }
                styleCache[cacheKey] = tagStyle;
            }
            if (tagStyle) webflowStyles.push(tagStyle);
        }

        if (node.classes && node.classes.length > 0) {
          builderNode.setAttribute('data-tailwind', node.classes.join(' '));
          
          for (const className of node.classes) {
             let safeClassName = className.replace(/[:/]/g, '-').replace(/[^a-zA-Z0-9-_]/g, '');
             if (!safeClassName) continue;

             let style = styleCache[safeClassName];
             if (!style) {
                 try { style = await webflow.getStyleByName(safeClassName); } catch(e) {}
                 
                 if (!style) {
                     try {
                       style = await webflow.createStyle(safeClassName);
                       
                       for (const bpName of ['main', 'medium', 'small', 'tiny']) {
                           const props = responsiveBlocks[bpName][`.${className}`] || {};
                           for (const [k, v] of Object.entries(props)) {
                               if (bpObjs[bpName] && bpName !== 'main') {
                                 await style.setProperty(k, v as string, { breakpoint: bpObjs[bpName] });
                               } else {
                                 await style.setProperty(k, v as string);
                               }
                           }
                       }

                       let targetBp = 'main';
                       let util = className;
                       const bpMatch = className.match(/^(lg|md|sm):(.+)$/);
                       if (bpMatch) {
                           if (bpMatch[1] === 'lg') targetBp = 'medium';
                           if (bpMatch[1] === 'md') targetBp = 'small';
                           if (bpMatch[1] === 'sm') targetBp = 'tiny';
                           util = bpMatch[2];
                       }

                       const css = getLayoutStyles(util);
                       if (util.startsWith('bg-')) { const cKey = util.replace('bg-', ''); if (tailwindColors[cKey]) css['background-color'] = tailwindColors[cKey]; }
                       if (util.startsWith('text-')) { const cKey = util.replace('text-', ''); if (tailwindColors[cKey]) css['color'] = tailwindColors[cKey]; }

                       for (const [k, v] of Object.entries(css)) {
                           if (bpObjs[targetBp] && targetBp !== 'main') {
                               await style.setProperty(k, v as string, { breakpoint: bpObjs[targetBp] });
                           } else {
                               await style.setProperty(k, v as string);
                           }
                       }
                     } catch(err) {}
                 }
                 styleCache[safeClassName] = style;
             }
             if (style) webflowStyles.push(style);
          }
        }

        // Image Guard
        if (node.tag === 'img') {
            let imgStyle = styleCache['global-img-guard'];
            if (!imgStyle) {
                try {
                  imgStyle = await webflow.createStyle('global-img-guard');
                  await imgStyle.setProperty('max-width', '100%');
                  await imgStyle.setProperty('height', 'auto');
                  await imgStyle.setProperty('display', 'inline-block');
                } catch(e) {}
                styleCache['global-img-guard'] = imgStyle;
            }
            if (imgStyle) webflowStyles.push(imgStyle);
        }

        if (inlineBgImage) {
            continuousId++;
            const bgStyleKey = `bg-inline-${continuousId}`;
            try {
              let bgStyle = await webflow.createStyle(bgStyleKey);
              await bgStyle.setProperty('background-image', inlineBgImage);
              await bgStyle.setProperty('background-size', 'cover');
              await bgStyle.setProperty('background-position', 'center');
              webflowStyles.push(bgStyle);
            } catch(err) {}
        }

        if (webflowStyles.length > 0) {
          try { await builderNode.setStyles(webflowStyles); } catch(err) {}
        }

        if (node.children && node.children.length > 0) {
          if (node.tag !== 'img') {
              for (const child of node.children) {
                if (child.type === 'text') {
                  const textBuilder = builderNode.append(webflow.elementPresets.DOM);
                  textBuilder.setTag('span');
                  textBuilder.setTextContent(child.content);
                } else if (child.type === 'element') {
                  const preset = getNativePreset(child.tag);
                  const childBuilder = builderNode.append(preset);
                  await constructTree(child, childBuilder);
                }
              }
          }
        }
      };

      const processedRoots = [];
      
      // Global Page Wrapper to prevent overflow
      const wrapperNode = webflow.elementBuilder(webflow.elementPresets.DOM);
      let wrapperStyle = await webflow.getStyleByName('global-page-wrapper');
      if (!wrapperStyle) {
          wrapperStyle = await webflow.createStyle('global-page-wrapper');
          await wrapperStyle.setProperty('overflow-x', 'hidden');
          await wrapperStyle.setProperty('width', '100%');
          await wrapperStyle.setProperty('max-width', '100vw');
          await wrapperStyle.setProperty('box-sizing', 'border-box');
      }
      wrapperNode.setStyles([wrapperStyle]);

      for (const node of ast) {
        if (node.type === 'text') continue; 
        const preset = getNativePreset(node.tag);
        const builderRoot = webflow.elementBuilder(preset);
        await constructTree(node, builderRoot);
        await wrapperNode.append(builderRoot);
      }

      await selectedElement.append(wrapperNode);

      setStatus('Success! Native Components & Elongation Guards mapped.');
      setHtmlInput(''); 
      
    } catch (error) {
      console.error(error);
      setStatus('Error building elements. Check console.');
    }
  };

  return (
    <div style={{ padding: '16px', fontFamily: 'sans-serif', color: '#ececec', backgroundColor: '#333', height: '100vh', display: 'flex', flexDirection: 'column', gap: '16px', overflowY: 'auto' }}>
      
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        {/* SECTION 1A: Prompt Copy */}
        <div style={{ backgroundColor: '#222', padding: '16px', borderRadius: '6px', border: '1px solid #444', display: 'flex', flexDirection: 'column' }}>
          <h2 style={{ marginTop: 0, fontSize: '14px', color: '#00e676', marginBottom: '8px' }}>1. Copy Prompt</h2>
          <p style={{ fontSize: '11px', color: '#aaa', margin: '0 0 12px 0', flex: 1 }}>
            Paste this instruction into Claude first.
          </p>
          <button onClick={handleCopyPrompt} style={{ width: '100%', padding: '8px', fontSize: '12px', background: copiedPrompt ? '#00e676' : '#0073e6', color: copiedPrompt ? '#000' : '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}>
            {copiedPrompt ? 'Copied!' : 'Copy AI Prompt'}
          </button>
        </div>

        {/* SECTION 1B: Config Copy (Highly Visible) */}
        <div style={{ backgroundColor: '#222', padding: '16px', borderRadius: '6px', border: '1px solid #444', display: 'flex', flexDirection: 'column' }}>
          <h2 style={{ marginTop: 0, fontSize: '14px', color: '#00e676', marginBottom: '8px' }}>2. Copy Config File</h2>
          <p style={{ fontSize: '11px', color: '#aaa', margin: '0 0 12px 0', flex: 1 }}>
            Attach this code as <strong>tailwind.config.js</strong>
          </p>
          <button onClick={handleCopyConfig} style={{ width: '100%', padding: '8px', fontSize: '12px', background: copiedConfig ? '#00e676' : '#444', color: copiedConfig ? '#000' : '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}>
            {copiedConfig ? 'Copied!' : 'Copy tailwind.config.js'}
          </button>
        </div>
      </div>

      {/* SECTION 2: The Compiler Dropzone */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', backgroundColor: '#222', padding: '16px', borderRadius: '6px', border: '1px solid #444' }}>
        <h2 style={{ marginTop: 0, fontSize: '14px', color: '#fff' }}>3. Webflow Compiler</h2>
        <p style={{ fontSize: '11px', color: '#aaa', marginBottom: '8px' }}>Select <strong>Body</strong> on the Webflow canvas, then paste Claude's HTML here.</p>
        
        <textarea
          value={htmlInput}
          onChange={(e) => setHtmlInput(e.target.value)}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          placeholder="> Paste code or drop HTML file here..."
          style={{
            flex: 1, minHeight: '150px', marginBottom: '10px', fontFamily: 'monospace', padding: '12px', boxSizing: 'border-box',
            backgroundColor: isDragging ? '#1a1a1a' : '#111', color: '#ececec', border: isDragging ? '2px dashed #00e676' : '1px solid #333',
            borderRadius: '6px', outline: 'none', resize: 'none', fontSize: '12px'
          }}
        />
        <button onClick={handleConvert} style={{ width: '100%', padding: '12px', backgroundColor: '#00e676', color: '#000', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' }}>
          Compile Layout
        </button>

        <div style={{ marginTop: '12px', minHeight: '20px', textAlign: 'center' }}>
          {status && <p style={{ margin: 0, fontSize: '12px', color: status.includes('Error') ? '#ff5252' : '#00e676', fontWeight: 'bold' }}>{status}</p>}
        </div>
      </div>
      
    </div>
  );
}

export default App;