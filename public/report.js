// "Report this website": a support chat that is no help. Nothing typed here is sent or stored.
(() => {
  const $ = (id) => document.getElementById(id);
  const chat = $('chat');
  const log = $('log');
  const replies = $('replies');

  // ---------- the script ----------
  // say: Yang Le talks, after typing for that many seconds. ask: waits for an answer, any answer.

  async function script(chat) {
    const { say, note, ask } = chat;
    await note('You are now connected with Yang Le.', 1);
    await say('Thank you for contacting Website Support. My name is Yang Le.', 1.5);
    await say('Are you Rocco?', 1.5);
    const who = await ask('Yes', 'No');
    if (/^\W*(no|nope|nah|n|not|i am not|i.?m not|someone else)\b/i.test(who)) return everyoneElse(chat);
    if (!/^\W*(yes|yeah|yep|yup|y|i am|i.?m|it.?s me|this is|rocco|unfortunately|sadly)\b/i.test(who)) await say('That sounds like something Rocco would say.', 2);
    return rocco(chat);
  }

  // Terrible service. Always denied.
  async function rocco({ say, note, ask, captcha, review, verdict }) {
    for (let appeal = 0; ; appeal++) {
      if (!appeal) {
        await say('I see. How can I help you today, Rocco?', 2.5);
        await ask('Take this website down', 'This website is about me');
        await say('I’m sorry to hear that.', 2);
        await say('To confirm, you would like to submit a compliment?', 2.5);
        await ask('No, a complaint', 'No');
        await say('Thank you. I have recorded your compliment.', 2.5);
        await say('What is your home address?', 2);
        await ask('The Staten Island Ferry', 'I would rather not say');
        await say('I have you on the Staten Island Ferry. Upper or lower deck?', 2.5);
        await ask('Lower deck', 'I do not live on the ferry');
        await say('Lower deck. Thank you.', 2);
      } else {
        await note('Your appeal has been assigned to Yang Le.', 1);
        await say('Thank you for filing an appeal. My name is Yang Le. We have not met.', 2.5);
      }
      await say('Can you describe the website?', 2);
      await ask('It has my name on it', 'You can see it');
      await say('One moment while I look at the website.', 1.5);
      await say('I have looked at the website.', 6);
      await say('It is very good.', 2.5);
      await ask('Let me speak to a manager', 'That is not the point');
      await say('Of course. I will transfer you to a manager.', 2);
      await note('Yang Le has left the chat.', 1);
      await note('Yang Le (Manager) has joined the chat.', 3.5);
      await say('Hello, this is Yang Le. I understand you have been speaking with Yang Le.', 3);
      await say('How would you rate Yang Le?', 2);
      await ask('1 star', 'You are Yang Le');
      await say('Thank you. Five stars.', 2);
      await say('Before I can process your report, I need to verify that you are Rocco.', 3);
      if (!appeal) {
        await say('Security question: how many times have you won the Royal League?', 2.5);
        const titles = await ask('At least once', 'Zero');
        if (/^\W*(0|zero|none|never)\b/i.test(titles)) await say('Correct. That must have been difficult to type.', 2.5);
        else await say('That is incorrect. The answer is zero.', 2.5);
      } else {
        await say('Have you won the Royal League since your last report?', 2.5);
        await ask('No', 'Not yet');
        await say('I did not need to ask.', 2);
      }
      await captcha(false);
      await say('You were unable to verify that you are Rocco.', 2.5);
      if (!appeal) {
        await say('Is there anyone who can vouch for you?', 2);
        await ask('My dog, Bailey', 'No');
        await say('We have a Bailey on file. One moment while I call.', 2);
        await say('I have spoken with Bailey. Bailey does not know you.', 6);
      }
      await say('This is consistent with our records of Rocco. We can continue.', 3);
      await say('Please review your report and press Submit.', 2);
      await review([['Website', 'RoccoPrivitera.com'], ['Type', 'Compliment'], ['Submitted by', 'Not Rocco'], ['Address', 'Staten Island Ferry, lower deck'], ['Royal League titles', '0'], ['Rating', '5 stars']], true);
      await say('Thank you. Your report will be reviewed within 90 business days.', 2);
      await say('The review is complete.', 3.5);
      await verdict({
        stamp: appeal ? 'DENIED AGAIN' : 'DENIED',
        suffix: appeal ? `-A${appeal}` : '',
        rows: [['Reviewed by', 'Yang Le'], ['Reason', REASONS[Math.min(appeal, REASONS.length - 1)]]],
        next: 'Appeal',
        reminder: 'This case is closed. You may appeal.',
      });
    }
  }

  // Wonderful service. Always approved, and always against Rocco.
  async function everyoneElse({ say, ask, captcha, review, verdict }) {
    await say('Thank you. That makes this much easier.', 2);
    await say('What is your relationship to Rocco?', 1.5);
    const relation = await ask(...Object.keys(RELATIONS));
    const [submittedBy, reaction] = RELATIONS[relation] ?? ['Someone who knows Rocco', 'I see. Thank you for telling me.'];
    await say(reaction, 2);
    for (let filed = 0; ; filed++) {
      await say(filed ? 'Welcome back. Would you like to report the website, or Rocco?' : 'Would you like to report the website, or Rocco?', 2);
      const target = await ask('The website', 'Rocco');
      await say(/rocco/i.test(target) ? 'Good choice.' : 'The website has done nothing wrong. I have put down Rocco.', 2);
      await say('What is your complaint about Rocco?', 1.5);
      const complaint = await ask(...Object.keys(COMPLAINTS));
      await say(COMPLAINTS[complaint] ?? 'Yes, we hear that one a lot.', 2);
      if (!filed) {
        await say('I just need to verify that you know Rocco.', 2);
        await captcha(true);
        await say('That was perfect. Rocco has never passed this.', 2);
      }
      await say('Please review your report and press Submit. Take your time.', 2);
      await review([['Against', 'Rocco Privitera'], ['Complaint', complaint], ['Submitted by', submittedBy], ['Evidence', 'Overwhelming']], false);
      await say('Thank you. Your report has been moved to the front of the line.', 1.5);
      await say('The review is complete.', 1);
      await verdict({
        stamp: 'APPROVED',
        good: true,
        suffix: filed ? `-${filed + 1}` : '',
        rows: [['Reviewed by', 'Yang Le'], ['Result', 'Rocco has been notified.']],
        next: 'File another report',
        reminder: 'You may file as many reports as you like.',
      });
    }
  }

  const RELATIONS = {
    'Friend': ['A friend', 'I am sorry to hear that.'],
    'Family': ['Family', 'We offer our support at this time.'],
    'I have beaten Rocco in the Royal League': ['A Royal League opponent', 'That does not narrow it down.'],
  };
  const COMPLAINTS = {
    'Has never won the Royal League': 'We have several open cases about this.',
    'Lives on a ferry': 'The ferry has also complained.',
    'Bailey deserves better': 'Bailey told us the same thing.',
  };

  const REASONS = [
    'The website was found to be accurate.',
    'The appeal was reviewed by Yang Le, who agreed with Yang Le.',
    'Only Royal League champions may remove a website.',
    'Bailey likes the website.',
    'We mailed you a form, but the ferry had already left.',
    'Yang Le is at lunch.',
  ];

  // ---------- how it runs ----------

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }
  function add(node) {
    log.append(node);
    log.scrollTop = log.scrollHeight;
    return node;
  }

  let stop = () => {}; // ends the current chat
  let answer = null; // set while Yang Le is waiting for a reply
  let busyWith = null; // set while a step has to be finished first

  function start() {
    stop();
    log.replaceChildren();
    replies.replaceChildren();
    answer = busyWith = null;
    let live = true;
    let timer;
    stop = () => { live = false; clearTimeout(timer); };

    // Once the chat is closed, waits never finish, which leaves the script parked for good.
    const wait = (seconds) => new Promise((resolve) => { timer = setTimeout(() => live && resolve(), seconds * 1000); });
    const caseNumber = `RP-${100000 + Math.floor(Math.random() * 900000)}`;

    const note = async (text, seconds) => { await wait(seconds); add(el('p', { className: 'note', textContent: text })); };
    const say = async (text, seconds) => {
      await wait(0.5);
      const typing = add(el('p', { className: 'typing', textContent: 'Yang Le is typing…' }));
      await wait(seconds);
      typing.remove();
      add(el('p', { className: 'them', textContent: text }));
    };
    const ask = async (...options) => {
      replies.replaceChildren(...options.map((text) => {
        const button = el('button', { type: 'button', textContent: text });
        button.addEventListener('click', () => send(text));
        return button;
      }));
      log.scrollTop = log.scrollHeight;
      const reply = await new Promise((resolve) => { answer = resolve; });
      answer = null;
      replies.replaceChildren();
      return reply;
    };
    const step = async (card, reminder, run) => {
      add(card);
      busyWith = reminder;
      await new Promise(run);
      busyWith = null;
      card.inert = true;
    };

    const captcha = (easy) => {
      const grid = el('div', { id: 'squares' });
      // All the same picture, just zoomed, turned or mirrored.
      const looks = ['none', 'scale(1.9)', 'scaleX(-1)', 'scale(3) translateY(8%)', 'rotate(180deg)', 'scale(1.4) rotate(-20deg)', 'scale(2.4) translate(12%, -14%)', 'scale(.6)', 'scale(1.7) scaleX(-1) rotate(12deg)'];
      looks.forEach((transform, i) => {
        const img = el('img', { src: '/icon.png', alt: 'Rocco' });
        img.style.transform = transform;
        const square = el('button', { type: 'button', ariaLabel: `Square ${i + 1}` }, img);
        square.setAttribute('aria-pressed', 'false');
        square.addEventListener('click', () => square.setAttribute('aria-pressed', square.getAttribute('aria-pressed') !== 'true'));
        grid.append(square);
      });
      const wrong = el('p', { className: 'wrong' });
      wrong.setAttribute('role', 'alert');
      const verify = el('button', { type: 'button', className: 'solid', textContent: 'Verify' });
      const card = el('div', { className: 'card' }, el('h3', { textContent: 'Select all squares containing Rocco' }), grid, wrong, verify);
      return step(card, 'Please complete the verification.', (done) => {
        let tries = 0;
        verify.addEventListener('click', () => {
          const squares = [...grid.children];
          const picked = squares.filter((s) => s.getAttribute('aria-pressed') === 'true').length;
          if (easy) {
            verify.disabled = true;
            wrong.className = 'right';
            wrong.textContent = 'Verified. Excellent work.';
            done();
            return;
          }
          if (!picked) { wrong.textContent = 'Please select at least one Rocco.'; return; }
          tries++;
          wrong.textContent = picked < 9 ? `Incorrect. You missed ${9 - picked === 1 ? 'a Rocco' : `${9 - picked} Roccos`}.` : 'Incorrect. One of these is not Rocco.';
          if (tries >= 3) { verify.disabled = true; wrong.textContent = 'Verification failed.'; done(); return; }
          for (const square of squares) square.setAttribute('aria-pressed', 'false');
        });
      });
    };

    const facts = (rows) => el('dl', {}, ...rows.flatMap(([name, value]) => [el('dt', { textContent: name }), el('dd', { textContent: value })]));

    const review = (rows, slippery) => {
      const submit = el('button', { type: 'button', className: 'solid', textContent: 'Submit' });
      const arena = el('div', { className: slippery ? 'arena' : 'arena still' }, submit);
      const card = el('div', { className: 'card' },
        el('h3', { textContent: 'Your report' }),
        facts(rows),
        arena);
      return step(card, 'Please press Submit.', (done) => {
        let dodges = 0;
        let justMoved = false;
        const spots = !slippery ? [] : [[0.02, 0.1], [0.95, 0.8], [0.1, 0.9], [0.9, 0.1], [0.45, 0.95], [0.5, 0.4]];
        const dodge = () => {
          const [x, y] = spots[dodges++];
          submit.style.left = `${x * (arena.clientWidth - submit.offsetWidth)}px`;
          submit.style.top = `${8 + y * (arena.clientHeight - submit.offsetHeight - 8)}px`;
        };
        // Moves the moment a finger lands or a mouse gets close, then ignores the click that follows.
        submit.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && dodges < spots.length) dodge(); });
        submit.addEventListener('pointerdown', () => { justMoved = dodges < spots.length; if (justMoved) dodge(); });
        submit.addEventListener('click', (e) => {
          if (e.detail && justMoved) return;
          submit.disabled = true;
          submit.textContent = 'Sent';
          done();
        });
      });
    };

    const verdict = ({ stamp, good, suffix, rows, next, reminder }) => {
      const button = el('button', { type: 'button', className: 'solid', textContent: next });
      const card = el('div', { className: 'card verdict' },
        el('div', { className: good ? 'stamp good' : 'stamp', textContent: stamp }),
        facts([['Case number', caseNumber + suffix], ...rows]),
        button);
      return step(card, reminder, (done) => button.addEventListener('click', done, { once: true }));
    };

    script({ say, note, ask, captcha, review, verdict });
  }

  function send(text) {
    add(el('p', { className: 'me', textContent: text }));
    if (answer) answer(text);
    else if (busyWith) add(el('p', { className: 'them', textContent: busyWith }));
  }

  $('say').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('message');
    const text = input.value.trim();
    input.value = '';
    if (text) send(text);
  });

  // Keeps the message box above the on-screen keyboard.
  const fit = () => {
    chat.style.setProperty('--chat-height', `${visualViewport.height}px`);
    if (innerWidth < 600) chat.style.top = `${visualViewport.offsetTop}px`;
    else chat.style.top = '';
    log.scrollTop = log.scrollHeight;
  };
  if (window.visualViewport) for (const type of ['resize', 'scroll']) visualViewport.addEventListener(type, () => chat.open && fit());

  $('report').addEventListener('click', () => {
    chat.showModal();
    if (window.visualViewport) fit();
    start();
  });
  $('chat-close').addEventListener('click', () => chat.close());
  chat.addEventListener('close', () => stop());
})();
