import React, { useState } from 'react';

declare const webflow: any;

function App() {
  const [htmlInput, setHtmlInput] = useState('');
  const [status, setStatus] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // --- 1. DEEP CSS PARSER (Now captures Tag-Level Styles) ---
  const extractAndParseCSS = (htmlString: string) => {
    const cssVars: { [key: string]: string } = {};
    const varRegex = /--([a-zA-Z0-9_-]+)\s*:\s*([^;}]+)/g;
    let varMatch;
    while ((varMatch = varRegex.exec(htmlString)) !== null) {
      cssVars[varMatch[1]] = varMatch[2].trim();
    }

    const tailwindColors: { [key: string]: string } = {};
    const twRegex = /"([a-zA-Z0-9-]+)"\s*:\s*"(#[0-9a-fA-F]{3,8})"/g;
    let twMatch;
    while ((twMatch = twRegex.exec(htmlString)) !== null) {
      tailwindColors[twMatch[1]] = twMatch[2];
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlString, 'text/html');
    const styleTags = doc.getElementsByTagName('style');
    let rawCSS = '';
    for (let i = 0; i < styleTags.length; i++) {
      rawCSS += styleTags[i].innerHTML + '\n';
    }

    let cleanCSS = rawCSS.replace(/@media[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
    cleanCSS = cleanCSS.replace(/\/\*[\s\S]*?\*\//g, '');

    const customBlocks: { [key: string]: any } = {};
    const descendantBlocks: { [key: string]: { ancestor: string; descendant: string; props: any } } = {};
    const pseudoBlocks: { [key: string]: { before?: any; after?: any } } = {};
    const blockRegex = /([^{]+)\{([^}]+)\}/g;
    let match;
    const UNSUPPORTED_PROPS = ['animation', 'animation-play-state', 'transition', 'transition-delay', 'will-change', 'content', 'pointer-events'];

    while ((match = blockRegex.exec(cleanCSS)) !== null) {
      const selectors = match[1].split(',').map(s => s.trim());
      const rules = match[2];
      const props: any = {};

      rules.split(';').forEach(rule => {
        const parts = rule.split(':');
        if (parts.length >= 2) {
          const key = parts[0].trim();
          let val = parts.slice(1).join(':').trim();

          if (UNSUPPORTED_PROPS.includes(key)) return;
          if (val.includes('var(--')) {
            val = val.replace(/var\(--([a-zA-Z0-9_-]+)\)/g, (m, vName) => cssVars[vName] || m);
          }
          if (key === 'opacity' && (val === '0' || val === '0.0')) val = '1';
          if (key === 'transform' && val.includes('translate')) return;

          if (key && val) props[key] = val;
        }
      });

      selectors.forEach(selector => {
        // Simple selector: Classes (.classname) or Tags (nav, footer)
        if (!selector.includes(' ') && !selector.includes(':') && !selector.includes('*')) {
          if (!customBlocks[selector]) customBlocks[selector] = {};
          Object.assign(customBlocks[selector], props);
          return;
        }

        // ::before / ::after on a simple base selector (e.g. ".hero::before")
        const pseudoMatch = selector.match(/^([^\s:*]+):{1,2}(before|after)$/);
        if (pseudoMatch) {
          const [, base, pseudo] = pseudoMatch;
          const key = pseudo as 'before' | 'after';
          if (!pseudoBlocks[base]) pseudoBlocks[base] = {};
          pseudoBlocks[base][key] = { ...(pseudoBlocks[base][key] || {}), ...props };
          return;
        }

        // Simple 2-level descendant selector (e.g. ".hero-content .eyebrow", ".main-nav a")
        const parts = selector.split(/\s+/);
        if (parts.length === 2 && !selector.includes(':') && !selector.includes('*') && !/[>+~]/.test(selector)) {
          const [ancestor, descendant] = parts;
          if (ancestor.startsWith('.')) {
            if (!descendantBlocks[selector]) descendantBlocks[selector] = { ancestor, descendant, props: {} };
            Object.assign(descendantBlocks[selector].props, props);
          }
        }
        // Anything else (3+ levels, combinators, attribute selectors) is still unsupported and dropped.
      });
    }
    return { customBlocks, tailwindColors, descendantBlocks, pseudoBlocks };
  };

  // --- 2. TAILWIND OMNI-TRANSLATOR ---
  const getLayoutStyles = (className: string) => {
    const styles: any = {};
    
    if (className === 'flex') styles['display'] = 'flex';
    if (className === 'flex-col') styles['flex-direction'] = 'column';
    if (className === 'flex-row') styles['flex-direction'] = 'row';
    if (className === 'flex-wrap') styles['flex-wrap'] = 'wrap';
    if (className === 'items-center') styles['align-items'] = 'center';
    if (className === 'items-start') styles['align-items'] = 'flex-start';
    if (className === 'items-end') styles['align-items'] = 'flex-end';
    if (className === 'justify-center') styles['justify-content'] = 'center';
    if (className === 'justify-between') styles['justify-content'] = 'space-between';
    if (className === 'flex-1') { styles['flex-grow'] = '1'; styles['flex-shrink'] = '1'; }
    if (className === 'shrink-0') styles['flex-shrink'] = '0';
    
    if (className === 'grid') styles['display'] = 'grid';
    if (className === 'grid-cols-1') styles['grid-template-columns'] = '1fr';
    if (className === 'grid-cols-2') styles['grid-template-columns'] = '1fr 1fr';
    if (className === 'grid-cols-3') styles['grid-template-columns'] = '1fr 1fr 1fr';

    if (className === 'w-full') styles['width'] = '100%';
    if (className === 'h-full') styles['height'] = '100%';
    if (className === 'min-h-screen') styles['min-height'] = '100vh';
    if (className === 'max-w-md') styles['max-width'] = '28rem';

    if (className === 'relative') styles['position'] = 'relative';
    if (className === 'absolute') styles['position'] = 'absolute';
    if (className === 'fixed') styles['position'] = 'fixed';
    if (className === 'sticky') styles['position'] = 'sticky';
    if (className === 'top-0') styles['top'] = '0px';
    if (className === 'bottom-0') styles['bottom'] = '0px';
    const zMatch = className.match(/^z-(\d+)$/); if (zMatch) styles['z-index'] = zMatch[1];
    if (className === 'overflow-hidden') styles['overflow'] = 'hidden';

    if (className === 'border') { styles['border-width'] = '1px'; styles['border-style'] = 'solid'; }
    if (className === 'border-b') { styles['border-bottom-width'] = '1px'; styles['border-style'] = 'solid'; }
    if (className === 'border-t') { styles['border-top-width'] = '1px'; styles['border-style'] = 'solid'; }
    if (className === 'border-l') { styles['border-left-width'] = '1px'; styles['border-style'] = 'solid'; }
    if (className === 'border-r') { styles['border-right-width'] = '1px'; styles['border-style'] = 'solid'; }
    if (className === 'border-x') { styles['border-left-width'] = '1px'; styles['border-right-width'] = '1px'; styles['border-style'] = 'solid'; }
    if (className === 'border-y') { styles['border-top-width'] = '1px'; styles['border-bottom-width'] = '1px'; styles['border-style'] = 'solid'; }

    if (className === 'object-cover') styles['object-fit'] = 'cover';
    if (className === 'object-contain') styles['object-fit'] = 'contain';
    if (className === 'text-center') styles['text-align'] = 'center';
    if (className === 'uppercase') styles['text-transform'] = 'uppercase';
    if (className === 'tracking-widest') styles['letter-spacing'] = '0.1em';
    const trackingArbitrary = className.match(/^tracking-\[(.+)\]$/); if (trackingArbitrary) styles['letter-spacing'] = trackingArbitrary[1];

    const textSmMatch = className.match(/^text-(xs|sm|base|lg|xl|2xl|3xl|4xl|5xl)$/);
    if (textSmMatch) {
        const sizes: any = { 'xs': { s: '12px', lh: '16px' }, 'sm': { s: '14px', lh: '20px' }, 'base': { s: '16px', lh: '24px' }, 'lg': { s: '18px', lh: '28px' }, 'xl': { s: '20px', lh: '28px' }, '2xl': { s: '24px', lh: '32px' }, '3xl': { s: '30px', lh: '36px' }, '4xl': { s: '36px', lh: '40px' }, '5xl': { s: '48px', lh: '1' } };
        styles['font-size'] = sizes[textSmMatch[1]].s; styles['line-height'] = sizes[textSmMatch[1]].lh;
    }

    const pMatch = className.match(/^p-(\d+)$/); if (pMatch) styles['padding'] = `${parseInt(pMatch[1]) * 4}px`;
    const pxMatch = className.match(/^px-(\d+)$/); if (pxMatch) { styles['padding-left'] = `${parseInt(pxMatch[1]) * 4}px`; styles['padding-right'] = `${parseInt(pxMatch[1]) * 4}px`; }
    const pyMatch = className.match(/^py-(\d+)$/); if (pyMatch) { styles['padding-top'] = `${parseInt(pyMatch[1]) * 4}px`; styles['padding-bottom'] = `${parseInt(pyMatch[1]) * 4}px`; }
    const ptMatch = className.match(/^pt-(\d+)$/); if (ptMatch) styles['padding-top'] = `${parseInt(ptMatch[1]) * 4}px`;
    const pbMatch = className.match(/^pb-(\d+)$/); if (pbMatch) styles['padding-bottom'] = `${parseInt(pbMatch[1]) * 4}px`;
    const mMatch = className.match(/^m-(\d+)$/); if (mMatch) styles['margin'] = `${parseInt(mMatch[1]) * 4}px`;
    const mxMatch = className.match(/^mx-(\d+)$/); if (mxMatch) { styles['margin-left'] = `${parseInt(mxMatch[1]) * 4}px`; styles['margin-right'] = `${parseInt(mxMatch[1]) * 4}px`; }
    const myMatch = className.match(/^my-(\d+)$/); if (myMatch) { styles['margin-top'] = `${parseInt(myMatch[1]) * 4}px`; styles['margin-bottom'] = `${parseInt(myMatch[1]) * 4}px`; }
    const gapMatch = className.match(/^gap-(\d+)$/); if (gapMatch) styles['gap'] = `${parseInt(gapMatch[1]) * 4}px`;
    
    if (className === 'max-w-container-max') styles['max-width'] = '1280px';
    if (className === 'px-margin-mobile') { styles['padding-left'] = '16px'; styles['padding-right'] = '16px'; }
    if (className === 'px-margin-desktop') { styles['padding-left'] = '32px'; styles['padding-right'] = '32px'; }
    if (className === 'mx-auto') { styles['margin-left'] = 'auto'; styles['margin-right'] = 'auto'; }

    return styles;
  };

  // --- 3. AST BUILDER ---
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
        if (FORBIDDEN_TAGS.includes(tag)) {
          return null; 
        }

        const attributes: { [key: string]: string } = {};
        for (let i = 0; i < elementNode.attributes.length; i++) {
          if (elementNode.attributes[i].name !== 'class') {
              attributes[elementNode.attributes[i].name] = elementNode.attributes[i].value;
          }
        }

        const element = {
          type: 'element', tag: tag, classes: Array.from(elementNode.classList), attributes: attributes, children: [] as any[]
        };

        elementNode.childNodes.forEach(child => {
          const childAST = buildAST(child);
          if (childAST) element.children.push(childAST);
        });

        if (tag === 'div' && element.children.length === 0 && element.classes.length === 0 && Object.keys(attributes).length === 0) {
            return null;
        }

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

  // --- 4. DROPZONE & EXECUTION ---
  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(false); };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (file.type === "text/html" || file.name.endsWith(".html") || file.name.endsWith(".txt")) {
        const reader = new FileReader();
        reader.onload = (event) => {
          if (event.target?.result) { setHtmlInput(event.target.result as string); setStatus(`[ LOADED ] ${file.name}`); }
        };
        reader.readAsText(file);
      } else { setStatus('Error: Invalid file format.'); }
    }
  };

  const handleConvert = async () => {
    if (!htmlInput.trim()) return setStatus('Please paste or drop HTML.');

    try {
      setStatus('Parsing Layout...');
      const { customBlocks, tailwindColors, descendantBlocks, pseudoBlocks } = extractAndParseCSS(htmlInput);
      const ast = parseHTMLToAST(htmlInput);
      
      const selectedElement = await webflow.getSelectedElement();
      if (!selectedElement) return setStatus('Error: Click on the Body canvas first.');

      setStatus('Mapping Layout Pipeline...');
      
      const INHERITABLE_PROPS = ['color', 'font-family'];

      // Pseudo-elements (::before/::after) have no real DOM node in the source HTML,
      // so a matching one is synthesized here as a real child div carrying the same styles.
      const createPseudoOverlay = async (parentLiveNode: any, props: any, classNameSeed: string) => {
        const overlayNode = await parentLiveNode.append(webflow.elementPresets.DOM);
        await overlayNode.setTag('div');
        const styleName = `pseudo-${classNameSeed}`.replace(/[^a-zA-Z0-9-]/g, '').substring(0, 55);
        let style = await webflow.getStyleByName(styleName);
        if (!style) {
          style = await webflow.createStyle(styleName);
          for (const [prop, val] of Object.entries(props)) {
            try { await style.setProperty(prop, val as string); } catch (e) {}
          }
        }
        await overlayNode.setStyles([style]);
      };

      // SURGICAL FIX: Switched builderNode to parentNode for Live Canvas Construction
      const constructTree = async (node: any, parentNode: any, ancestorClasses: Set<string> = new Set(), inheritedStyles: any = {}) => {
        // Append live DOM element immediately to satisfy Webflow API
        const liveNode = await parentNode.append(webflow.elementPresets.DOM);

        // Await tag mutations
        try {
            await liveNode.setTag(node.tag);
        } catch (e) {}

        let inlineBgImage = '';

        if (node.attributes) {
          for (const [key, value] of Object.entries(node.attributes)) {
             let safeValue = value as string;
             if (safeValue.includes('http://')) safeValue = safeValue.replace('http://', 'https://');
             if (key === 'style') {
                 const bgMatch = safeValue.match(/background-image\s*:\s*(url\([^)]+\))/);
                 if (bgMatch) inlineBgImage = bgMatch[1];
             } else if (key !== 'class') {
                 await liveNode.setAttribute(key, safeValue); // Awaited attribute
             }
          }
        }

        let combinedCSS: any = {};

        // 1. Appy Tag-Level Styles (e.g. nav, footer)
        if (customBlocks[node.tag]) {
            Object.assign(combinedCSS, customBlocks[node.tag]);
        }

        // 2. Apply Class-Level Styles
        if (node.classes && node.classes.length > 0) {
            node.classes.forEach((className: string) => {
              const baseClass = className.includes(':') ? className.split(':').pop()?.split('/')[0] || '' : className.split('/')[0];
              
              Object.assign(combinedCSS, getLayoutStyles(baseClass));
              if (customBlocks['.' + baseClass]) Object.assign(combinedCSS, customBlocks['.' + baseClass]);

              if (baseClass.startsWith('bg-')) {
                const cKey = baseClass.replace('bg-', '');
                if (tailwindColors[cKey]) combinedCSS['background-color'] = tailwindColors[cKey];
              } else if (baseClass.startsWith('text-')) {
                const cKey = baseClass.replace('text-', '');
                if (tailwindColors[cKey]) combinedCSS['color'] = tailwindColors[cKey];
              } else if (baseClass.startsWith('border-')) {
                const cKey = baseClass.replace('border-', '');
                if (tailwindColors[cKey]) {
                    combinedCSS['border-color'] = tailwindColors[cKey];
                    combinedCSS['border-style'] = 'solid'; 
                }
              }
            });
        }

        // 3. Apply Descendant-Selector Overrides (e.g. ".hero-content .eyebrow", ".main-nav a")
        Object.values(descendantBlocks).forEach((rule: any) => {
          const matchesDescendant = rule.descendant.startsWith('.')
            ? (node.classes || []).includes(rule.descendant.slice(1))
            : node.tag === rule.descendant;
          if (matchesDescendant && ancestorClasses.has(rule.ancestor.slice(1))) {
            Object.assign(combinedCSS, rule.props);
          }
        });

        // 4. Apply Inline Backgrounds (inline style attribute wins over stylesheet rules)
        if (inlineBgImage) {
            combinedCSS['background-image'] = inlineBgImage;
            combinedCSS['background-size'] = 'cover';
            combinedCSS['background-position'] = 'center';
        }

        // 5. Fill in inherited properties (color, font-family) this node doesn't set itself,
        // since Webflow gives every new element its own default tag styling rather than
        // truly cascading from the parent's applied CSS.
        INHERITABLE_PROPS.forEach(prop => {
          if (!(prop in combinedCSS) && inheritedStyles[prop]) {
            combinedCSS[prop] = inheritedStyles[prop];
          }
        });

        const nextAncestorClasses = new Set(ancestorClasses);
        (node.classes || []).forEach((c: string) => nextAncestorClasses.add(c));
        const nextInherited = { ...inheritedStyles };
        INHERITABLE_PROPS.forEach(prop => { if (combinedCSS[prop]) nextInherited[prop] = combinedCSS[prop]; });

        // Resolve any matching ::before / ::after rules for this node
        let beforeProps: any = null;
        let afterProps: any = null;
        const pseudoKeys = [node.tag, ...((node.classes || []).map((c: string) => '.' + c))];
        pseudoKeys.forEach(k => {
          if (pseudoBlocks[k]?.before) beforeProps = { ...(beforeProps || {}), ...pseudoBlocks[k].before };
          if (pseudoBlocks[k]?.after) afterProps = { ...(afterProps || {}), ...pseudoBlocks[k].after };
        });

        // Finally, generate Master Class and Inject CSS
        if (Object.keys(combinedCSS).length > 0) {
            let masterClassName = (node.classes && node.classes.length > 0) ? node.classes.join('-').replace(/[^a-zA-Z0-9-]/g, '') : `custom-${node.tag}`;
            if (masterClassName.length > 55) masterClassName = masterClassName.substring(0, 55);

            let style = await webflow.getStyleByName(masterClassName);
            if (!style) {
                style = await webflow.createStyle(masterClassName);
                for (const [prop, val] of Object.entries(combinedCSS)) {
                    try {
                        await style.setProperty(prop, val as string);
                    } catch (cssErr) {
                        console.warn(`Webflow rejected ${prop}: ${val} for ${masterClassName}`);
                    }
                }
            }
            await liveNode.setStyles([style]); // Awaited styling
        }

        if (beforeProps) {
          await createPseudoOverlay(liveNode, beforeProps, `${(node.classes && node.classes[0]) || node.tag}-before`);
        }

        if (node.children && node.children.length > 0) {
          if (node.tag !== 'img') {
              for (const child of node.children) {
                if (child.type === 'text') {
                  const textBuilder = await liveNode.append(webflow.elementPresets.DOM);
                  await textBuilder.setTag('span');
                  await textBuilder.setTextContent(child.content);
                } else if (child.type === 'element') {
                  // Recursively pass the live element down the tree, carrying ancestor classes + inherited styles
                  await constructTree(child, liveNode, nextAncestorClasses, nextInherited);
                }
              }
          }
        }

        if (afterProps) {
          await createPseudoOverlay(liveNode, afterProps, `${(node.classes && node.classes[0]) || node.tag}-after`);
        }
      };

      // Construct directly onto the selected canvas element
      for (const node of ast) {
        if (node.type === 'text') continue; 
        await constructTree(node, selectedElement);
      }

      setStatus('Pipeline Complete! Header and Footer fully styled.');
      setHtmlInput(''); 
      
    } catch (error) {
      console.error(error);
      setStatus('Error building elements. Check the browser console.');
    }
  };

  return (
    <div style={{ padding: '16px', fontFamily: 'sans-serif', color: '#ececec', backgroundColor: '#333', height: '100vh' }}>
      <h2 style={{ marginTop: 0, fontSize: '18px' }}>HTML to Webflow</h2>
      <p style={{ fontSize: '12px', color: '#aaa' }}>1. Select Canvas Body.<br/>2. Drop your file.</p>

      <textarea
        value={htmlInput}
        onChange={(e) => setHtmlInput(e.target.value)}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        placeholder="> Drag & drop an .html file directly into this box."
        style={{
          width: '100%', height: '200px', marginBottom: '10px', fontFamily: 'monospace', padding: '8px', boxSizing: 'border-box',
          backgroundColor: isDragging ? '#1a1a1a' : '#222', color: '#00e676', border: isDragging ? '2px dashed #00e676' : '1px solid #444',
          borderRadius: '4px', outline: 'none'
        }}
      />
      <button onClick={handleConvert} style={{ width: '100%', padding: '10px', backgroundColor: '#0073e6', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}>
        Compile Structural Layout
      </button>

      <div style={{ marginTop: '12px' }}>
        {status && <p style={{ margin: 0, fontSize: '13px', color: status.includes('Error') ? '#ff5252' : '#00e676', fontWeight: 'bold' }}>{status}</p>}
      </div>
    </div>
  );
}

export default App;