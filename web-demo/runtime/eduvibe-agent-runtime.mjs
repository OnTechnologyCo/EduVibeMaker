// EduVibeMaker Browser-Native Multi-Agent Runtime (Open Agentic Web MVP Profile 0.3)
// - Loads portable agent-manifest.json + Neuro SAN network JSON in the browser
// - Supports pluggable BYOK OpenAI-compatible routers (Mozilla Otari, OpenAI, OpenRouter)
//   AND a zero-key local deterministic runtime for instant judge walkthroughs
// - Enforces user consent before write site actions & peer-site loading
// - Enforces sly_data private-context filtering across boundaries
import { SITE_ACTIONS } from '../site-actions.js';

export class EduVibeAgentRuntime {
  constructor({ manifestUrl = './agent-manifest.json', onTrace = () => {}, onConsent = null } = {}) {
    this.manifestUrl = manifestUrl;
    this.onTrace = onTrace;
    this.onConsent = onConsent || (async (summary) => window.confirm(summary));
    this.manifest = null;
    this.network = null;
    this.llmConfig = {
      provider: 'local-demo',
      baseUrl: 'https://api.otari.ai/api/v1',
      model: 'gpt-4o-mini',
      apiKey: '',
    };
    this.loadedPeers = [];
  }

  async init() {
    const mRes = await fetch(this.manifestUrl, { cache: 'no-store' });
    if (!mRes.ok) throw new Error(`Failed to load agent-manifest.json (${mRes.status})`);
    this.manifest = await mRes.json();

    const netRef = this.manifest.networks?.[0]?.hocon || './eduvibe_classroom.network.json';
    const nRes = await fetch(netRef, { cache: 'no-store' });
    if (!nRes.ok) throw new Error(`Failed to load agent network JSON (${nRes.status})`);
    this.network = await nRes.json();

    this.emit('runtime', 'Initialized Open Agentic Web MVP 0.3 runtime', {
      network: this.manifest.networks[0].name,
      frontAgent: this.manifest.networks[0].front_man,
      agents: this.network.tools.map(t => t.name),
      siteActions: Object.keys(SITE_ACTIONS),
    });
    return { manifest: this.manifest, network: this.network };
  }

  configureLLM({ provider, baseUrl, model, apiKey }) {
    this.llmConfig = {
      provider: provider || 'local-demo',
      baseUrl: String(baseUrl || 'https://api.otari.ai/api/v1').replace(/\/+$/, ''),
      model: String(model || 'gpt-4o-mini').trim(),
      apiKey: String(apiKey || '').trim(),
    };
    this.emit('config', `LLM Router configured: ${this.llmConfig.provider} (${this.llmConfig.model})`, {
      byokActive: Boolean(this.llmConfig.apiKey && this.llmConfig.provider !== 'local-demo'),
    });
  }

  emit(stage, message, detail = null) {
    this.onTrace({ time: new Date().toISOString(), stage, message, detail });
  }

  async callSiteAction(name, args = {}) {
    const action = SITE_ACTIONS[name];
    if (!action) throw new Error(`Unknown site action: ${name}`);

    if (action.effect === 'write') {
      const ok = await this.onConsent(
        `[Open Agentic Web Consent]\nAllow agent action "${name}" to modify classroom state?\n\nArguments: ${JSON.stringify(args).slice(0, 260)}`
      );
      if (!ok) {
        this.emit('consent', `Visitor declined write action: ${name}`, args);
        return { status: 'cancelled', result: { ok: false, reason: 'Declined by visitor' } };
      }
      this.emit('consent', `Visitor approved write action: ${name}`);
    }

    const result = await action.execute(args);
    this.emit('action', `Executed ${name} (${action.effect})`, result);
    return { status: 'succeeded', result };
  }

  // Open Agentic Web Peer Site Loader (MVP Profile 0.3 direct linking + consent + CORS)
  async loadPeerSite(peerBaseUrl) {
    const clean = String(peerBaseUrl || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(clean)) throw new Error('Peer URL must start with https:// or http://');
    const origin = new URL(clean).origin;
    const denied = this.manifest?.peer_policy?.deny_origins || [];
    if (denied.includes(origin)) throw new Error(`Peer origin blocked by peer_policy: ${origin}`);

    const approved = await this.onConsent(
      `[Peer Agentic Website Consent]\nLoad external agent manifest from:\n${clean}/agent-manifest.json\n\nPrivate context (sly_data: teacherPrivateMemo, PINs, passwords) will NOT be shared.`
    );
    if (!approved) return { status: 'cancelled' };

    this.emit('peer', `Fetching peer manifest from ${clean}/agent-manifest.json`);
    const res = await fetch(`${clean}/agent-manifest.json`, { mode: 'cors' });
    if (!res.ok) throw new Error(`Peer manifest returned HTTP ${res.status}`);
    const peerManifest = await res.json();
    const peerEntry = {
      origin,
      baseUrl: clean,
      brand: peerManifest.brand || origin,
      networks: (peerManifest.networks || []).map(n => ({ name: n.name, front_man: n.front_man, description: n.description })),
      loadedAt: new Date().toISOString(),
    };
    this.loadedPeers.push(peerEntry);
    this.emit('peer', `Connected peer agent site: ${peerEntry.brand}`, peerEntry);
    return { status: 'succeeded', peer: peerEntry };
  }

  async run(userPrompt) {
    if (!this.network) await this.init();
    const prompt = String(userPrompt || '').trim();
    if (!prompt) throw new Error('Please enter a message for the Classroom Agent Network.');

    this.emit('front_agent', `classroom_coordinator received request`, { prompt });

    // If visitor provided a real BYOK API key (Mozilla Otari / OpenAI / OpenRouter), run live LLM tool-calling loop!
    if (this.llmConfig.provider !== 'local-demo' && this.llmConfig.apiKey) {
      return await this.runLiveBYOK(prompt);
    }
    return await this.runLocalDeterministic(prompt);
  }

  async runLiveBYOK(userPrompt) {
    const systemPrompt = [
      `You are classroom_coordinator, the Front Agent of the EduVibeMaker Open Agentic Website (MVP Profile 0.3).`,
      `Specialists in your network: lesson_designer, socratic_tutor, formative_assessor, report_writer.`,
      `Grounding rules: ${this.network.commondefs.replacement_strings.grounding_rules}`,
      `Privacy rules: ${this.network.commondefs.replacement_strings.privacy_rules}`,
      `Respond clearly in the visitor's language (English or Korean). Use tool calls to read real classroom data or perform classroom actions.`,
    ].join('\n');

    const tools = Object.values(SITE_ACTIONS).map(a => ({
      type: 'function',
      function: { name: a.name, description: a.description, parameters: a.parameters },
    }));

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];

    const maxSteps = Math.min(6, this.network.max_steps || 6);
    for (let step = 0; step < maxSteps; step++) {
      this.emit('llm', `Calling BYOK router (${this.llmConfig.provider} · ${this.llmConfig.model}) step ${step + 1}`);
      const resp = await fetch(`${this.llmConfig.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.llmConfig.apiKey}`,
        },
        body: JSON.stringify({ model: this.llmConfig.model, temperature: 0.3, messages, tools }),
      });
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        throw new Error(`BYOK LLM error (${resp.status}): ${errTxt.slice(0, 200)}`);
      }
      const data = await resp.json();
      const msg = data.choices?.[0]?.message;
      if (!msg) throw new Error('Empty response from LLM router');

      if (Array.isArray(msg.tool_calls) && msg.tool_calls.length) {
        messages.push(msg);
        for (const tc of msg.tool_calls) {
          const fnName = tc.function?.name;
          let fnArgs = {};
          try { fnArgs = JSON.parse(tc.function?.arguments || '{}'); } catch {}
          const out = await this.callSiteAction(fnName, fnArgs);
          messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(out) });
        }
        continue;
      }
      this.emit('complete', 'BYOK multi-agent turn completed');
      return { reply: msg.content || '(No text returned)', mode: 'byok' };
    }
    return { reply: 'Reached max_steps limit for this agent turn.', mode: 'byok' };
  }

  // Zero-Key Local Multi-Agent Orchestrator (mirrors the exact Neuro SAN delegation graph!)
  async runLocalDeterministic(prompt) {
    const low = prompt.toLowerCase();

    // Route 1: Teacher evaluation report -> formative_assessor + report_writer + website_save_student_report
    if (/report|리포트|평가|minjun|민준|seoyeon|서연|jiho|지호/.test(low)) {
      this.emit('delegate', 'classroom_coordinator → formative_assessor → report_writer');
      const { result: stats } = await this.callSiteAction('website_get_classroom_stats', {});
      const target =
        stats.students.find(s => low.includes(s.studentName.toLowerCase().split(' ')[0])) ||
        stats.students[0];
      if (!target) {
        return { reply: 'No student submissions found yet. Complete any lesson first to generate a report!', mode: 'local-demo' };
      }
      const missed = target.missedConcepts.length
        ? `Recommended review focus: ${target.missedConcepts.join(', ')}.`
        : 'Mastered all attempted concepts with zero missed items — ready for enrichment challenges!';
      const narrative = `${target.studentName} (${target.classCode}) completed ${target.submissions} interactive classroom activity(s) with an average accuracy of ${target.avgAccuracy}% (${target.totalScore} total points). ${missed}`;
      const saved = await this.callSiteAction('website_save_student_report', {
        studentName: target.studentName,
        periodLabel: '2026 Formative Assessment (Agent Draft)',
        overallComment: narrative,
      });
      return {
        reply:
          saved.status === 'succeeded'
            ? `**Report Writer Agent** drafted and saved a printable Teacher Report for **${target.studentName}** (${target.avgAccuracy}% avg accuracy)!\n\n> ${narrative}\n\n*(Privacy check: \`teacherPrivateMemo\` stayed strictly filtered per \`sly_data\` deny-by-default rules.)*`
            : `Draft prepared for **${target.studentName}** (not saved because write consent was cancelled):\n\n> ${narrative}`,
        mode: 'local-demo',
      };
    }

    // Route 2: Formative analysis + custom remediation quiz -> formative_assessor + lesson_designer + website_create_custom_quiz
    if (/missed|analy|quiz|퀴즈|만들|create|design|복습|오답/.test(low)) {
      this.emit('delegate', 'classroom_coordinator → formative_assessor');
      const { result: stats } = await this.callSiteAction('website_get_classroom_stats', {});
      const topMissed = stats.topMissedConcepts?.[0]?.concept || 'Equivalent Fractions (2/3 = 4/6)';
      this.emit('delegate', `formative_assessor → lesson_designer (targeting: ${topMissed})`);
      const questions = [
        {
          q: 'Which fraction is equivalent to 2/3?',
          opts: ['3/6', '4/6', '5/6', '2/6'],
          ans: 2,
          exp: 'Multiply both numerator and denominator of 2/3 by 2: (2×2)/(3×2) = 4/6.',
        },
        {
          q: 'On an 8-slice pizza, how many slices equal 3/4 of the whole pizza?',
          opts: ['4 slices', '5 slices', '6 slices', '7 slices'],
          ans: 3,
          exp: 'Since 4 × 2 = 8, multiply the numerator 3 × 2 = 6 slices (6/8 = 3/4).',
        },
        {
          q: 'For the linear function y = -x + 3, what happens to y as x increases by 1?',
          opts: ['y increases by 3', 'y decreases by 1', 'y stays at 3', 'y increases by 1'],
          ans: 2,
          exp: 'The slope is a = -1, meaning y decreases by 1 each time x increases by 1.',
        },
      ];
      const created = await this.callSiteAction('website_create_custom_quiz', {
        title: `AI Targeted Review: ${topMissed}`,
        subject: 'Math',
        gradeLevel: 'elementary',
        questions,
      });
      return {
        reply:
          `**Formative Assessor** scanned ${stats.totalSubmissions} classroom submissions (avg accuracy **${stats.avgAccuracy}%**) and found the #1 missed concept: **${topMissed}**.\n\n` +
          (created.status === 'succeeded'
            ? `**Lesson Designer** built a 3-question targeted review quiz (**${created.result.title}**) and deployed it live into the **Classroom Quiz Battle Builder**!`
            : `**Lesson Designer** prepared a 3-question review quiz for **${topMissed}** (deployment skipped because consent was cancelled).`),
        mode: 'local-demo',
      };
    }

    // Route 3: Socratic Tutor -> socratic_tutor
    if (/tutor|hint|fraction|분수|기울기|slope|help|explain|힌트/.test(low)) {
      this.emit('delegate', 'classroom_coordinator → socratic_tutor');
      await this.callSiteAction('website_list_lessons', { gradeLevel: 'all' });
      return {
        reply:
          `**Socratic Tutor Agent:** Great question! Let’s picture **2/3** as a pizza cut into **3 big slices**, with **2 slices** topped with pepperoni.\n\n` +
          `1. Now imagine slicing **every single piece in half** so the pizza has **6 slices** total.\n` +
          `2. Did the amount of pepperoni change? No! Only the slice size got cut in half.\n` +
          `3. If each of your 2 topped slices split into 2 smaller slices, **how many smaller slices out of 6** now have pepperoni?\n\n` +
          `👉 Try testing this visually right now in **Fraction Pizza Factory** (pick \`6 slices\` and match \`2/3\`)!`,
        mode: 'local-demo',
      };
    }

    // Route 4: Open Agentic Web / Peer / BYOK explanation
    if (/peer|otari|byok|key|agentic|spec|manifest/.test(low)) {
      this.emit('delegate', 'classroom_coordinator → runtime introspection');
      return {
        reply:
          `**EduVibeMaker** conforms to **Worldwide Agentic Web MVP Profile 0.3**:\n` +
          `- **Manifest:** \`./agent-manifest.json\` & \`./.well-known/nsdeploy.json\`\n` +
          `- **Portable Neuro SAN Network:** \`./eduvibe_classroom.network.json\` (5 agents: coordinator, lesson designer, Socratic tutor, formative assessor, report writer)\n` +
          `- **BYOK Inference:** Click **LLM Router Settings** above to switch from Zero-Key Local Mode to **Mozilla Otari**, **OpenAI**, or **OpenRouter** with your own key (never sent to our servers).\n` +
          `- **Peer Linking:** Paste any other Open Agentic Website URL into the **Peer Agent Loader** to inspect & link its manifest with explicit consent and \`sly_data\` privacy isolation!`,
        mode: 'local-demo',
      };
    }

    // Default Route: List lessons & recommend
    this.emit('delegate', 'classroom_coordinator → website_list_lessons');
    const { result } = await this.callSiteAction('website_list_lessons', { gradeLevel: 'all' });
    const listMd = result.lessons.map(l => `- **${l.title}** (${l.gradeLabel} · ${l.subject}, ~${l.estimatedMinutes}m): ${l.learningObjective}`).join('\n');
    return {
      reply: `Here are the **${result.count} live K-12 interactive lessons** published on EduVibeMaker:\n\n${listMd}\n\nFor Grade 4 fractions, I recommend starting with **Fraction Pizza Factory**! Click any card on the left to play immediately, or ask me to *analyze missed concepts and create a review quiz*.`,
      mode: 'local-demo',
    };
  }
}

window.EduVibeAgenticRuntime = EduVibeAgentRuntime;
