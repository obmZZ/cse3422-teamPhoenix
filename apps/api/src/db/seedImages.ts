import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { config } from '../config.js';
import { newId } from '../lib/ids.js';
import { removeMediaFiles } from '../lib/images.js';

/**
 * Original, locally generated academic illustrations used only by the demo
 * seed. They are deliberately diagrammatic (not stock photography) and are
 * re-encoded through the same WebP pipeline used for user uploads.
 */
interface SeedArtwork {
  slug: string;
  alt: string;
  svg: string;
}

const paper = '#f2ecdf';
const ink = '#1d232b';
// UIU palette: Slate for diagram headings, burnt UIU Orange for rules and
// callouts, and UIU Indigo for secondary notes.
const blue = '#2f4858';
const rust = '#ad4708';
const green = '#485680';
const dim = '#7a817f';

const fontSans = "'DejaVu Sans', 'Liberation Sans', sans-serif";
const fontSerif = "'DejaVu Serif', 'Liberation Serif', serif";

function frame(meta: string, title: string, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200" viewBox="0 0 1600 1200">
    <defs>
      <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#d8d1c2" stroke-width="1"/>
      </pattern>
      <pattern id="micro" width="8" height="8" patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r="0.7" fill="#cdc5b5"/>
      </pattern>
    </defs>
    <rect width="1600" height="1200" fill="${paper}"/>
    <rect width="1600" height="1200" fill="url(#grid)" opacity="0.55"/>
    <rect width="1600" height="1200" fill="url(#micro)" opacity="0.5"/>
    <rect x="54" y="52" width="1492" height="1096" fill="none" stroke="${ink}" stroke-width="2" opacity="0.65"/>
    <text x="98" y="118" fill="${blue}" font-family="${fontSans}" font-size="19" font-weight="700" letter-spacing="4">${meta}</text>
    <text x="98" y="188" fill="${ink}" font-family="${fontSerif}" font-size="48" font-weight="700">${title}</text>
    <line x1="98" y1="218" x2="1502" y2="218" stroke="${ink}" stroke-width="1.5" opacity="0.5"/>
    <text x="1502" y="118" text-anchor="end" fill="${dim}" font-family="${fontSans}" font-size="16" letter-spacing="2">UIU · DEMO STUDY NOTE</text>
    ${body}
    <text x="98" y="1108" fill="${dim}" font-family="${fontSans}" font-size="15" letter-spacing="1">QONNECT ACADEMIC ARCHIVE · FICTIONAL DEMO MATERIAL</text>
    <text x="1502" y="1108" text-anchor="end" fill="${dim}" font-family="${fontSans}" font-size="15">PAGE 1 / 1</text>
  </svg>`;
}

function artworkSvg(slug: string): SeedArtwork {
  if (slug === 'avl-tree') {
    return {
      slug,
      alt: 'Hand-drawn AVL tree with balance factors and a right-rotation diagram.',
      svg: frame(
        'CSE 2214 · DATA STRUCTURES',
        'AVL rotations, drawn out',
        `<g font-family="${fontSans}">
          <circle cx="410" cy="380" r="45" fill="#fbf8f0" stroke="${ink}" stroke-width="3"/>
          <text x="410" y="391" text-anchor="middle" fill="${ink}" font-size="30" font-weight="700">8</text>
          <text x="410" y="335" text-anchor="middle" fill="${blue}" font-size="15">bf = +1</text>
          <line x1="380" y1="415" x2="294" y2="493" stroke="${ink}" stroke-width="2.5"/>
          <line x1="440" y1="415" x2="526" y2="493" stroke="${ink}" stroke-width="2.5"/>
          <circle cx="270" cy="530" r="40" fill="#fbf8f0" stroke="${ink}" stroke-width="3"/>
          <text x="270" y="540" text-anchor="middle" fill="${ink}" font-size="28" font-weight="700">5</text>
          <text x="270" y="491" text-anchor="middle" fill="${green}" font-size="15">bf = 0</text>
          <circle cx="550" cy="530" r="40" fill="#fbf8f0" stroke="${ink}" stroke-width="3"/>
          <text x="550" y="540" text-anchor="middle" fill="${ink}" font-size="28" font-weight="700">12</text>
          <text x="550" y="491" text-anchor="middle" fill="${green}" font-size="15">bf = 0</text>
          <line x1="239" y1="562" x2="190" y2="638" stroke="${ink}" stroke-width="2"/>
          <line x1="301" y1="562" x2="350" y2="638" stroke="${ink}" stroke-width="2"/>
          <circle cx="175" cy="670" r="34" fill="#fbf8f0" stroke="${ink}" stroke-width="2.5"/>
          <text x="175" y="679" text-anchor="middle" fill="${ink}" font-size="24">3</text>
          <circle cx="365" cy="670" r="34" fill="#fbf8f0" stroke="${ink}" stroke-width="2.5"/>
          <text x="365" y="679" text-anchor="middle" fill="${ink}" font-size="24">6</text>
          <path d="M 525 625 C 610 640, 638 600, 660 545" fill="none" stroke="${rust}" stroke-width="3" marker-end="url(#arrow)"/>
          <defs><marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${rust}"/></marker></defs>
          <text x="610" y="680" fill="${rust}" font-family="${fontSerif}" font-style="italic" font-size="22">left-left case → one right rotation</text>

          <g transform="translate(885 320)">
            <rect x="0" y="0" width="555" height="570" fill="#fbf8f0" stroke="${ink}" stroke-width="1.5" opacity="0.92"/>
            <text x="34" y="46" fill="${rust}" font-family="${fontSans}" font-size="17" font-weight="700" letter-spacing="2">RULE OF THUMB</text>
            <text x="34" y="92" fill="${ink}" font-family="${fontSerif}" font-size="30" font-weight="700">Height is the contract.</text>
            <text x="34" y="140" fill="${ink}" font-size="19">1. Insert as a normal BST.</text>
            <text x="34" y="176" fill="${ink}" font-size="19">2. Walk back up the path.</text>
            <text x="34" y="212" fill="${ink}" font-size="19">3. Rotate at the first |bf| &gt; 1.</text>
            <text x="34" y="248" fill="${ink}" font-size="19">4. Recompute heights bottom-up.</text>
            <line x1="34" y1="280" x2="520" y2="280" stroke="${ink}" opacity="0.3"/>
            <text x="34" y="326" fill="${green}" font-family="${fontSerif}" font-style="italic" font-size="24">balance = height(left) − height(right)</text>
            <text x="34" y="388" fill="${ink}" font-size="18">Never patch a tree by swapping values.</text>
            <text x="34" y="418" fill="${ink}" font-size="18">Rotate the pointers. Draw the result.</text>
            <g transform="translate(34 475)">
              <text x="0" y="0" fill="${dim}" font-size="15" letter-spacing="1">EXAM CHECK</text>
              <text x="0" y="38" fill="${ink}" font-family="${fontSerif}" font-style="italic" font-size="24">Can you name the case before rotating?</text>
            </g>
          </g>
          <text x="98" y="840" fill="${blue}" font-size="17" letter-spacing="2">OBSERVATION</text>
          <text x="98" y="884" fill="${ink}" font-family="${fontSerif}" font-style="italic" font-size="28">The tree above is already balanced; the rotation removes a future imbalance.</text>
          <text x="98" y="950" fill="${ink}" font-size="20">Track the path from the inserted node back to the root. The first unbalanced ancestor decides the case.</text>
          <path d="M 98 975 C 400 1000, 800 960, 1220 982" fill="none" stroke="${ink}" stroke-width="1" opacity="0.45"/>
        </g>`,
      ),
    };
  }

  if (slug === 'database-normalization') {
    return {
      slug,
      alt: 'Entity relationship table sketch showing student, course, and enrollment relations with 3NF annotations.',
      svg: frame(
        'CSE 3231 · DATABASE SYSTEMS',
        'One ERD, three normal forms',
        `<g font-family="${fontSans}">
          <g transform="translate(88 290)">
            <rect width="420" height="330" fill="#fbf8f0" stroke="${ink}" stroke-width="2"/>
            <rect width="420" height="58" fill="${ink}"/>
            <text x="26" y="37" fill="${paper}" font-size="22" font-weight="700" letter-spacing="1">STUDENT</text>
            <text x="26" y="96" fill="${blue}" font-size="18">student_id</text><text x="26" y="126" fill="${dim}" font-size="14">PK · text</text>
            <text x="26" y="172" fill="${ink}" font-size="18">full_name</text>
            <text x="26" y="218" fill="${ink}" font-size="18">department</text>
            <text x="26" y="264" fill="${ink}" font-size="18">advisor_id</text>
          </g>
          <g transform="translate(596 290)">
            <rect width="420" height="330" fill="#fbf8f0" stroke="${ink}" stroke-width="2"/>
            <rect width="420" height="58" fill="${blue}"/>
            <text x="26" y="37" fill="#fff" font-size="22" font-weight="700" letter-spacing="1">COURSE</text>
            <text x="26" y="96" fill="${blue}" font-size="18">course_code</text><text x="26" y="126" fill="${dim}" font-size="14">PK · text</text>
            <text x="26" y="172" fill="${ink}" font-size="18">title</text>
            <text x="26" y="218" fill="${ink}" font-size="18">credit</text>
            <text x="26" y="264" fill="${ink}" font-size="18">department</text>
          </g>
          <g transform="translate(1104 290)">
            <rect width="380" height="330" fill="#fbf8f0" stroke="${ink}" stroke-width="2"/>
            <rect width="380" height="58" fill="${rust}"/>
            <text x="26" y="37" fill="#fff" font-size="20" font-weight="700" letter-spacing="1">ENROLLMENT</text>
            <text x="26" y="96" fill="${rust}" font-size="17">student_id + course_code</text><text x="26" y="124" fill="${dim}" font-size="14">composite key</text>
            <text x="26" y="170" fill="${ink}" font-size="18">trimester</text>
            <text x="26" y="216" fill="${ink}" font-size="18">grade</text>
            <text x="26" y="262" fill="${ink}" font-size="18">attempt_no</text>
          </g>
          <line x1="514" y1="450" x2="590" y2="450" stroke="${rust}" stroke-width="2"/>
          <text x="522" y="437" text-anchor="middle" fill="${rust}" font-size="20">1 : n</text>
          <line x1="1022" y1="450" x2="1098" y2="450" stroke="${rust}" stroke-width="2"/>
          <text x="1060" y="437" text-anchor="middle" fill="${rust}" font-size="20">n : 1</text>
          <g transform="translate(1104 680)">
            <text x="0" y="0" fill="${green}" font-size="18" font-weight="700" letter-spacing="2">WHY 3NF?</text>
            <text x="0" y="45" fill="${ink}" font-family="${fontSerif}" font-style="italic" font-size="25">No non-key fact depends on another non-key fact.</text>
          </g>
          <g transform="translate(88 690)">
            <text x="0" y="0" fill="${blue}" font-size="17" letter-spacing="3">NORMALIZATION TRACE</text>
            <line x1="0" y1="20" x2="828" y2="20" stroke="${ink}" opacity="0.3"/>
            <text x="0" y="66" fill="${ink}" font-size="19">1NF</text><text x="100" y="66" fill="${dim}" font-size="18">atomic values, candidate key chosen</text>
            <text x="0" y="112" fill="${ink}" font-size="19">2NF</text><text x="100" y="112" fill="${dim}" font-size="18">no partial dependency on a composite key</text>
            <text x="0" y="158" fill="${ink}" font-size="19">3NF</text><text x="100" y="158" fill="${dim}" font-size="18">no transitive dependency between non-key attributes</text>
            <text x="0" y="222" fill="${rust}" font-family="${fontSerif}" font-style="italic" font-size="24">Test with a counter-example, not a vibe.</text>
          </g>
          <g transform="translate(88 1000)">
            <text x="0" y="0" fill="${dim}" font-size="16">DRAWING CONVENTION → identify key, draw dependency arrow, split the relation, repeat.</text>
          </g>
        </g>`,
      ),
    };
  }

  if (slug === 'integration-parts') {
    return {
      slug,
      alt: 'Worked calculus solution for the integral of x squared e to the x using integration by parts.',
      svg: frame(
        'MAT 1201 · DIFFERENTIAL CALCULUS',
        'Integration by parts, slowly',
        `<g font-family="${fontSerif}">
          <text x="100" y="300" fill="${ink}" font-size="34">Evaluate</text>
          <text x="420" y="315" fill="${ink}" font-size="58">∫ x² e<tspan baseline-shift="super" font-size="38">x</tspan> dx</text>
          <line x1="420" y1="338" x2="790" y2="338" stroke="${ink}" opacity="0"/>
          <text x="100" y="390" fill="${blue}" font-family="${fontSans}" font-size="18" letter-spacing="2">CHOOSE U AND DV</text>
          <text x="100" y="450" fill="${ink}" font-size="30">u = x²</text>
          <text x="420" y="450" fill="${ink}" font-size="30">dv = e<tspan baseline-shift="super" font-size="20">x</tspan> dx</text>
          <text x="100" y="505" fill="${dim}" font-size="26">du = 2x dx</text>
          <text x="420" y="505" fill="${dim}" font-size="26">v = e<tspan baseline-shift="super" font-size="18">x</tspan></text>
          <line x1="100" y1="558" x2="1502" y2="558" stroke="${ink}" opacity="0.25"/>
          <text x="100" y="626" fill="${ink}" font-size="30">∫ x² e<tspan baseline-shift="super" font-size="20">x</tspan> dx = x² e<tspan baseline-shift="super" font-size="20">x</tspan> − ∫ 2x e<tspan baseline-shift="super" font-size="20">x</tspan> dx</text>
          <text x="100" y="700" fill="${rust}" font-family="${fontSans}" font-size="17" letter-spacing="2">THE SECOND PASS</text>
          <text x="100" y="760" fill="${ink}" font-size="28">u = 2x</text>
          <text x="420" y="760" fill="${ink}" font-size="28">dv = e<tspan baseline-shift="super" font-size="19">x</tspan> dx</text>
          <text x="100" y="810" fill="${dim}" font-size="25">du = 2 dx</text>
          <text x="420" y="810" fill="${dim}" font-size="25">v = e<tspan baseline-shift="super" font-size="17">x</tspan></text>
          <text x="100" y="890" fill="${ink}" font-size="30">= x² e<tspan baseline-shift="super" font-size="20">x</tspan> − 2x e<tspan baseline-shift="super" font-size="20">x</tspan> + 2e<tspan baseline-shift="super" font-size="20">x</tspan> + C</text>
          <rect x="920" y="690" width="580" height="280" fill="#fbf8f0" stroke="${green}" stroke-width="2"/>
          <text x="950" y="735" fill="${green}" font-family="${fontSans}" font-size="16" font-weight="700" letter-spacing="2">ANSWER, FACTORED</text>
          <text x="950" y="800" fill="${ink}" font-size="36">e<tspan baseline-shift="super" font-size="24">x</tspan> (x² − 2x + 2) + C</text>
          <text x="950" y="862" fill="${dim}" font-size="22">Differentiate to check the result.</text>
          <text x="950" y="902" fill="${blue}" font-family="${fontSans}" font-size="16" letter-spacing="1">CHOOSE U SO THAT DU GETS SIMPLER.</text>
          <text x="100" y="1010" fill="${ink}" font-family="${fontSans}" font-size="20">Pattern: polynomial × exponential → integration by parts, repeated until the polynomial disappears.</text>
          <text x="100" y="1050" fill="${rust}" font-family="${fontSerif}" font-style="italic" font-size="27">Write the intermediate integral; do not skip the second pass.</text>
        </g>`,
      ),
    };
  }

  if (slug === 'thevenin-circuit') {
    return {
      slug,
      alt: 'Circuit diagram for a Thevenin equivalent with a voltage source, two resistors, and open terminals.',
      svg: frame(
        'EEE 2113 · ELECTRICAL CIRCUITS',
        'Thévenin, terminal by terminal',
        `<g font-family="${fontSans}">
          <rect x="120" y="290" width="780" height="520" fill="none" stroke="${ink}" stroke-width="2" stroke-dasharray="10 8"/>
          <text x="150" y="332" fill="${dim}" font-size="16" letter-spacing="2">LINEAR TWO-TERMINAL NETWORK</text>
          <line x1="220" y1="470" x2="220" y2="650" stroke="${ink}" stroke-width="3"/>
          <circle cx="220" cy="560" r="58" fill="#fbf8f0" stroke="${ink}" stroke-width="3"/>
          <text x="220" y="550" text-anchor="middle" fill="${ink}" font-size="24">12 V</text>
          <text x="220" y="582" text-anchor="middle" fill="${dim}" font-size="16">DC source</text>
          <line x1="220" y1="470" x2="470" y2="470" stroke="${ink}" stroke-width="3"/>
          <line x1="470" y1="470" x2="470" y2="510" stroke="${ink}" stroke-width="3"/>
          <rect x="430" y="510" width="80" height="34" fill="#fbf8f0" stroke="${ink}" stroke-width="3"/>
          <text x="540" y="535" fill="${rust}" font-size="22">R₁ = 4 Ω</text>
          <line x1="470" y1="544" x2="470" y2="710" stroke="${ink}" stroke-width="3"/>
          <line x1="470" y1="710" x2="690" y2="710" stroke="${ink}" stroke-width="3"/>
          <line x1="690" y1="710" x2="690" y2="650" stroke="${ink}" stroke-width="3"/>
          <rect x="650" y="616" width="80" height="34" fill="#fbf8f0" stroke="${ink}" stroke-width="3"/>
          <text x="755" y="615" fill="${rust}" font-size="22">R₂ = 6 Ω</text>
          <line x1="690" y1="616" x2="690" y2="470" stroke="${ink}" stroke-width="3"/>
          <line x1="690" y1="470" x2="820" y2="470" stroke="${ink}" stroke-width="3"/>
          <circle cx="820" cy="470" r="7" fill="${ink}"/><text x="842" y="477" fill="${ink}" font-size="28" font-weight="700">A</text>
          <line x1="690" y1="710" x2="820" y2="710" stroke="${ink}" stroke-width="3"/>
          <circle cx="820" cy="710" r="7" fill="${ink}"/><text x="842" y="717" fill="${ink}" font-size="28" font-weight="700">B</text>
          <text x="730" y="595" fill="${blue}" font-family="${fontSerif}" font-style="italic" font-size="22">open terminals</text>
          <line x1="220" y1="650" x2="690" y2="650" stroke="${ink}" stroke-width="3"/>
          <g transform="translate(1000 290)">
            <text x="0" y="0" fill="${blue}" font-size="17" letter-spacing="3">THE METHOD</text>
            <line x1="0" y1="22" x2="500" y2="22" stroke="${ink}" opacity="0.3"/>
            <text x="0" y="74" fill="${ink}" font-size="20">1. Remove the load; find Vₒ𝒸.</text>
            <text x="0" y="118" fill="${ink}" font-size="20">2. Kill sources; find Rₜₕ.</text>
            <text x="0" y="162" fill="${ink}" font-size="20">3. Reconnect: Vₜₕ in series with Rₜₕ.</text>
            <rect x="0" y="228" width="500" height="190" fill="#fbf8f0" stroke="${ink}" stroke-width="1.5"/>
            <text x="26" y="272" fill="${rust}" font-size="16" letter-spacing="2">VOLTAGE DIVIDER</text>
            <text x="26" y="330" fill="${ink}" font-family="${fontSerif}" font-size="30">Vₒ𝒸 = 12 · 6/(4+6)</text>
            <text x="26" y="382" fill="${ink}" font-family="${fontSerif}" font-size="30">Vₜₕ = 7.2 V</text>
            <text x="0" y="490" fill="${dim}" font-size="17">Rₜₕ: replace the 12 V source with a wire →</text>
            <text x="0" y="522" fill="${ink}" font-size="20">4 Ω ∥ 6 Ω = 2.4 Ω</text>
            <text x="0" y="596" fill="${green}" font-family="${fontSerif}" font-style="italic" font-size="25">Draw the equivalent circuit before substituting numbers.</text>
          </g>
          <text x="120" y="900" fill="${blue}" font-size="17" letter-spacing="2">CHECK YOUR SIGNS</text>
          <text x="120" y="944" fill="${ink}" font-size="21">Keep terminal A positive. A current arrow drawn into A changes the sign of the load equation.</text>
          <text x="120" y="992" fill="${ink}" font-size="21">If a dependent source is present, Rₜₕ cannot be found by simply switching the source off.</text>
        </g>`,
      ),
    };
  }

  if (slug === 'tcp-handshake') {
    return {
      slug,
      alt: 'Sequence diagram of the TCP three-way handshake between client and server.',
      svg: frame(
        'CSE 3411 · COMPUTER NETWORKS',
        'The three-way handshake',
        `<g font-family="${fontSans}">
          <line x1="330" y1="310" x2="330" y2="900" stroke="${ink}" stroke-width="2.5"/>
          <line x1="1270" y1="310" x2="1270" y2="900" stroke="${ink}" stroke-width="2.5"/>
          <rect x="220" y="270" width="220" height="56" fill="${ink}"/>
          <text x="330" y="307" text-anchor="middle" fill="${paper}" font-size="21" font-weight="700">CLIENT</text>
          <rect x="1160" y="270" width="220" height="56" fill="${blue}"/>
          <text x="1270" y="307" text-anchor="middle" fill="#fff" font-size="21" font-weight="700">SERVER</text>

          <line x1="330" y1="420" x2="1260" y2="470" stroke="${rust}" stroke-width="3"/>
          <polygon points="1260,470 1238,456 1242,476" fill="${rust}"/>
          <text x="640" y="419" fill="${rust}" font-size="23" font-weight="700">SYN · seq = x</text>
          <text x="640" y="446" fill="${dim}" font-size="16">"I want to open a connection; my sequence starts at x."</text>

          <line x1="1270" y1="570" x2="340" y2="620" stroke="${blue}" stroke-width="3"/>
          <polygon points="340,620 362,606 358,626" fill="${blue}"/>
          <text x="620" y="567" fill="${blue}" font-size="23" font-weight="700">SYN + ACK · seq = y, ack = x + 1</text>
          <text x="620" y="594" fill="${dim}" font-size="16">"I heard you; my sequence starts at y; I expect x+1."</text>

          <line x1="330" y1="720" x2="1260" y2="770" stroke="${green}" stroke-width="3"/>
          <polygon points="1260,770 1238,756 1242,776" fill="${green}"/>
          <text x="640" y="719" fill="${green}" font-size="23" font-weight="700">ACK · ack = y + 1</text>
          <text x="640" y="746" fill="${dim}" font-size="16">"I heard your side too. Both sequence spaces are now synchronised."</text>

          <g transform="translate(120 950)">
            <text x="0" y="0" fill="${ink}" font-family="${fontSerif}" font-style="italic" font-size="27">Two messages agree; the third confirms that both directions work.</text>
          </g>
          <g transform="translate(1000 300)">
            <rect x="0" y="0" width="440" height="220" fill="#fbf8f0" stroke="${ink}" stroke-width="1.5"/>
            <text x="24" y="34" fill="${rust}" font-size="16" letter-spacing="2">WHAT EACH FLAG DOES</text>
            <text x="24" y="76" fill="${ink}" font-size="18">SYN → synchronise sequence</text>
            <text x="24" y="112" fill="${ink}" font-size="18">ACK → acknowledge receipt</text>
            <text x="24" y="148" fill="${ink}" font-size="18">FIN / RST → close / reset</text>
            <text x="24" y="188" fill="${dim}" font-family="${fontSerif}" font-style="italic" font-size="18">State lives on both ends.</text>
          </g>
        </g>`,
      ),
    };
  }

  if (slug === 'subnetting') {
    return {
      slug,
      alt: 'Subnetting reference sheet mapping CIDR prefixes to subnet masks and usable hosts.',
      svg: frame(
        'CSE 3411 · COMPUTER NETWORKS',
        'Subnetting without panic',
        `<g font-family="${fontSans}">
          <text x="100" y="290" fill="${blue}" font-size="17" letter-spacing="3">BORROW BITS FROM THE HOST PART</text>
          <text x="100" y="346" fill="${ink}" font-family="${fontSerif}" font-size="31">192.168.10.0 / 26</text>
          <text x="100" y="400" fill="${dim}" font-size="20">mask 255.255.255.192 · block size 64 · 62 usable hosts</text>
          <line x1="100" y1="438" x2="1500" y2="438" stroke="${ink}" opacity="0.3"/>
          <g transform="translate(100 500)">
            <rect width="1400" height="380" fill="#fbf8f0" stroke="${ink}" stroke-width="1.5"/>
            <line x1="0" y1="62" x2="1400" y2="62" stroke="${ink}" opacity="0.4"/>
            <text x="30" y="40" fill="${dim}" font-size="16" letter-spacing="2">PREFIX</text>
            <text x="300" y="40" fill="${dim}" font-size="16" letter-spacing="2">SUBNET MASK</text>
            <text x="760" y="40" fill="${dim}" font-size="16" letter-spacing="2">BLOCK</text>
            <text x="1010" y="40" fill="${dim}" font-size="16" letter-spacing="2">USABLE HOSTS</text>
            <text x="30" y="116" fill="${ink}" font-size="24">/24</text><text x="300" y="116" fill="${ink}" font-size="24">255.255.255.0</text><text x="760" y="116" fill="${ink}" font-size="24">256</text><text x="1010" y="116" fill="${ink}" font-size="24">254</text>
            <text x="30" y="176" fill="${ink}" font-size="24">/25</text><text x="300" y="176" fill="${ink}" font-size="24">255.255.255.128</text><text x="760" y="176" fill="${ink}" font-size="24">128</text><text x="1010" y="176" fill="${ink}" font-size="24">126</text>
            <text x="30" y="236" fill="${rust}" font-size="24" font-weight="700">/26</text><text x="300" y="236" fill="${rust}" font-size="24">255.255.255.192</text><text x="760" y="236" fill="${rust}" font-size="24">64</text><text x="1010" y="236" fill="${rust}" font-size="24">62</text>
            <text x="30" y="296" fill="${ink}" font-size="24">/27</text><text x="300" y="296" fill="${ink}" font-size="24">255.255.255.224</text><text x="760" y="296" fill="${ink}" font-size="24">32</text><text x="1010" y="296" fill="${ink}" font-size="24">30</text>
            <text x="30" y="352" fill="${ink}" font-size="24">/28</text><text x="300" y="352" fill="${ink}" font-size="24">255.255.255.240</text><text x="760" y="352" fill="${ink}" font-size="24">16</text><text x="1010" y="352" fill="${ink}" font-size="24">14</text>
          </g>
          <g transform="translate(100 948)">
            <text x="0" y="0" fill="${green}" font-size="17" letter-spacing="2">RANGE FOR /26</text>
            <text x="0" y="44" fill="${ink}" font-family="${fontSerif}" font-size="27">Network .0 · first host .1 · last host .62 · broadcast .63</text>
            <text x="0" y="92" fill="${rust}" font-family="${fontSerif}" font-style="italic" font-size="24">Subtract two: network and broadcast are not host addresses.</text>
          </g>
        </g>`,
      ),
    };
  }

  return {
    slug: 'osi-layers',
    alt: 'Stacked OSI model diagram with all seven layers and example protocols.',
    svg: frame(
      'CSE 3411 · COMPUTER NETWORKS',
      'Seven layers, one packet',
      `<g font-family="${fontSans}">
        <text x="110" y="280" fill="${dim}" font-size="17" letter-spacing="2">ENCAPSULATION, TOP TO BOTTOM</text>
        <g transform="translate(110 310)">
          <rect width="760" height="76" fill="#fbf8f0" stroke="${ink}" stroke-width="2"/><text x="24" y="34" fill="${blue}" font-size="16">7</text><text x="64" y="34" fill="${ink}" font-size="22" font-weight="700">Application</text><text x="340" y="34" fill="${dim}" font-size="17">HTTP · DNS · SMTP</text><text x="24" y="60" fill="${dim}" font-size="15">what the user means</text>
          <rect y="84" width="760" height="76" fill="#fbf8f0" stroke="${ink}" stroke-width="2"/><text x="24" y="118" fill="${blue}" font-size="16">6</text><text x="64" y="118" fill="${ink}" font-size="22" font-weight="700">Presentation</text><text x="340" y="118" fill="${dim}" font-size="17">TLS · compression · encoding</text><text x="24" y="144" fill="${dim}" font-size="15">how bytes are represented</text>
          <rect y="168" width="760" height="76" fill="#fbf8f0" stroke="${ink}" stroke-width="2"/><text x="24" y="202" fill="${blue}" font-size="16">5</text><text x="64" y="202" fill="${ink}" font-size="22" font-weight="700">Session</text><text x="340" y="202" fill="${dim}" font-size="17">dialog state · resume</text><text x="24" y="228" fill="${dim}" font-size="15">who is talking, for how long</text>
          <rect y="252" width="760" height="76" fill="#fbf8f0" stroke="${ink}" stroke-width="2"/><text x="24" y="286" fill="${blue}" font-size="16">4</text><text x="64" y="286" fill="${ink}" font-size="22" font-weight="700">Transport</text><text x="340" y="286" fill="${dim}" font-size="17">TCP · UDP · ports</text><text x="24" y="312" fill="${dim}" font-size="15">end-to-end delivery</text>
          <rect y="336" width="760" height="76" fill="#fbf8f0" stroke="${ink}" stroke-width="2"/><text x="24" y="370" fill="${blue}" font-size="16">3</text><text x="64" y="370" fill="${ink}" font-size="22" font-weight="700">Network</text><text x="340" y="370" fill="${dim}" font-size="17">IP · ICMP · routing</text><text x="24" y="396" fill="${dim}" font-size="15">which path across networks</text>
          <rect y="420" width="760" height="76" fill="#fbf8f0" stroke="${ink}" stroke-width="2"/><text x="24" y="454" fill="${blue}" font-size="16">2</text><text x="64" y="454" fill="${ink}" font-size="22" font-weight="700">Data link</text><text x="340" y="454" fill="${dim}" font-size="17">Ethernet · Wi-Fi · MAC</text><text x="24" y="480" fill="${dim}" font-size="15">the next hop on the local link</text>
          <rect y="504" width="760" height="76" fill="#fbf8f0" stroke="${ink}" stroke-width="2"/><text x="24" y="538" fill="${blue}" font-size="16">1</text><text x="64" y="538" fill="${ink}" font-size="22" font-weight="700">Physical</text><text x="340" y="538" fill="${dim}" font-size="17">copper · fibre · radio</text><text x="24" y="564" fill="${dim}" font-size="15">signals on a medium</text>
          <line x1="20" y1="0" x2="20" y2="580" stroke="${rust}" stroke-width="3"/>
          <polygon points="20,590 10,570 30,570" fill="${rust}"/>
          <text x="42" y="620" fill="${rust}" font-family="${fontSerif}" font-style="italic" font-size="24">Each layer adds a header; the receiver peels it off.</text>
        </g>
        <g transform="translate(960 310)">
          <text x="0" y="0" fill="${blue}" font-size="17" letter-spacing="2">PACKET WALK</text>
          <line x1="0" y1="20" x2="480" y2="20" stroke="${ink}" opacity="0.3"/>
          <text x="0" y="70" fill="${ink}" font-size="19">Application message</text>
          <text x="0" y="112" fill="${ink}" font-size="19">→ TCP segment (port, seq)</text>
          <text x="0" y="154" fill="${ink}" font-size="19">→ IP packet (address)</text>
          <text x="0" y="196" fill="${ink}" font-size="19">→ Ethernet frame (MAC)</text>
          <text x="0" y="238" fill="${ink}" font-size="19">→ bits on the wire</text>
          <g transform="translate(0 310)">
            <rect width="470" height="220" fill="#fbf8f0" stroke="${green}" stroke-width="2"/>
            <text x="24" y="38" fill="${green}" font-size="16" font-weight="700" letter-spacing="2">COMMON EXAM MIX-UP</text>
            <text x="24" y="82" fill="${ink}" font-family="${fontSerif}" font-style="italic" font-size="24">Ports belong to transport.</text>
            <text x="24" y="120" fill="${ink}" font-family="${fontSerif}" font-style="italic" font-size="24">Addresses belong to network.</text>
            <text x="24" y="158" fill="${ink}" font-family="${fontSerif}" font-style="italic" font-size="24">Frames belong to the link.</text>
          </g>
          <text x="0" y="600" fill="${dim}" font-size="17">Mnemonic: All People Seem To Need Data Processing.</text>
        </g>
      </g>`,
      ),
  };
}

export interface SeedImageResult {
  id: string;
  storageKey: string;
  thumbKey: string;
  width: number;
  height: number;
  sizeBytes: number;
  altText: string;
}

/** Render one illustration into the upload directory and return metadata. */
export async function createSeedImage(slug: string): Promise<SeedImageResult> {
  const artwork = artworkSvg(slug);
  const id = newId();
  const full = await sharp(Buffer.from(artwork.svg))
    .resize(1600, 1200)
    .webp({ quality: 86, effort: 4 })
    .toBuffer();
  const thumb = await sharp(full)
    .resize(900, 900, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80, effort: 3 })
    .toBuffer();

  const storageKey = `${id}.webp`;
  const thumbKey = `${id}-thumb.webp`;
  await fs.mkdir(config.uploadDir, { recursive: true });
  try {
    await Promise.all([
      fs.writeFile(path.join(config.uploadDir, storageKey), full),
      fs.writeFile(path.join(config.uploadDir, thumbKey), thumb),
    ]);
  } catch (error) {
    // Never leave half of a generated demo image pair behind if one write fails.
    await removeMediaFiles(storageKey, thumbKey);
    throw error;
  }
  const meta = await sharp(full).metadata();

  return {
    id,
    storageKey,
    thumbKey,
    width: meta.width ?? 1600,
    height: meta.height ?? 1200,
    sizeBytes: full.byteLength,
    altText: artwork.alt,
  };
}
