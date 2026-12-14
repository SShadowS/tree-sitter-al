#!/usr/bin/env python3
"""
Grammar Health Check - Regression detection for tree-sitter-al grammar

Captures grammar metrics and compares to baseline to detect regressions.
Use --save-baseline to create/update the baseline after verified changes.
Use without arguments to check current state against baseline.

Run from the repository root — grammar.js and src/scanner.c are read relative to
the working directory.

Usage:
    python tools/check_grammar_health.py              # Check against baseline
    python tools/check_grammar_health.py --save-baseline  # Save current state as baseline
    python tools/check_grammar_health.py --json       # Output as JSON
    python tools/check_grammar_health.py --ci         # CI mode (exit code 1 on regression)
"""

import re
import sys
import json
import argparse
import subprocess
from pathlib import Path
from datetime import datetime

# Repository root, not tools/ — the baseline is a repo-level artifact and lived
# beside grammar.js before this script moved under tools/.
BASELINE_FILE = Path(__file__).resolve().parent.parent / '.grammar_baseline.json'

# _find_unused_rules()/_find_missing_definitions() below use a regex over `$.name`
# and `name: $ =>` text, not a real JS parser, so they have known blind spots.
# The baseline currently carries 36 entries that are each one of exactly four
# false-positive shapes, not real debt — verified by reading every one against
# grammar.js (2026-08-10 review, Task 20 fix round 1; the 28th, the
# CALC_FORMULA_PROPERTY_NAME external, added with issue #21; the 29th to 31st,
# the DIRECTIVE_EOL and NEGATIVE_INTEGER/DECIMAL externals, config-oracle Task 18;
# the 32nd, the preproc_conditional_property_value alias target, G6; the 33rd,
# the MALFORMED_DIRECTIVE external, B2, which no rule references at all; the 34th,
# the SCANNER_HOOK external, B2 fix round 1, referenced only from `extras`; the
# 35th and 36th, the ML_PROPERTY_NAME and NAMESPACES_PROPERTY_NAME externals, B4; the
# 37th to 45th, B5: externals `_table_relation_property_name` and six more already
# counted by shape 1, plus the alias-only names `table_relation_value` and
# `preproc_conditional_property_value` of shape 3 -- all nine re-verified against
# grammar.js in the B5 final review as false positives; the 46th, B5b: the external
# `_link_property_name` (shape 1, declared in `externals` at [18], used only through
# `alias($._link_property_name, $.property_name)`), re-verified against grammar.js; the
# 47th, issue #39: the external `_preproc_open_before_else` (shape 1, declared in
# `externals` at [19], used only through `alias(..., $.preproc_open)`); the 48th, B13 (deferred
# item 37): the external `_option_members_property_name` (shape 1, declared in `externals` at [20],
# used only through `alias(..., $.property_name)`); the 49th, state review C1: the external
# `_endif_mark` (shape 1, declared in `externals` at [3], used only in `preproc_endif`); the 50th,
# issue #44 F1: `preproc_split_paren_close`, a name that exists only as an `alias(..., $.preproc_split_paren_close)`
# target (verified 2026-11-15); IMPL-01: the external `_implementation_property_name` (shape 1,
# declared in `externals` at [21], used only through `alias(..., $.property_name)`)):
#
#   1. External scanner tokens (17) — declared in `externals: $ => [...]` and
#      never given a `name: $ =>` rule body, e.g. `property_name`
#      (the PROPERTY_NAME scanner token). Reported as "missing" because the
#      only definition-shaped pattern the regex looks for doesn't apply to
#      externals.
#   2. Object/extension declarations built through a helper function (13) —
#      e.g. `table_declaration: _object_with_id('table')`. The regex requires
#      a literal `$ =>` right after the colon; a helper-function call doesn't
#      match even though the rule is genuinely defined.
#   3. Legitimate `alias()` targets (3) — `aggregate_function` (grammar.js
#      `field('function', alias($.identifier, $.aggregate_function))`),
#      `object_type_keyword` (`alias(choice(...), $.object_type_keyword)`) and
#      `preproc_conditional_property_value`
#      (`alias($._property_value_conditional, $.preproc_conditional_property_value)`).
#      Real nodes with no `name: $ =>` definition by design — `alias()` is how
#      a rule gets renamed in the tree without one.
#   4. `unused_rules` via computed member access (3) — `entitlement_keyword`,
#      `profile_keyword`, `profileextension_keyword`, all referenced only as
#      `$[keyword_name + '_keyword']` in a loop. The reference-finding regex
#      only matches literal dot access (`$.name`), so a computed lookup is
#      invisible to it even though the rule is used.
#
# If this count grows on a future --save-baseline, re-derive which category
# each new entry falls into before accepting it — don't assume it's another
# false positive. BASELINE_NOTE below is written into the JSON file itself so
# this explanation survives every future regeneration, not just this comment.
BASELINE_NOTE = (
    "The known_unused/known_missing entries below are regex-detector false "
    "positives, not confirmed dead code -- see the comment above BASELINE_NOTE "
    "in tools/check_grammar_health.py for the four categories and how each was "
    "verified. Re-verify before assuming a NEW entry is also a false positive."
)

class GrammarHealthChecker:
    def __init__(self):
        self.metrics = {}
        self.issues = []

    def collect_metrics(self):
        """Collect all grammar health metrics."""
        self.metrics = {
            'timestamp': datetime.now().isoformat(),
            'rule_count': self._count_rules(),
            'conflict_count': self._count_conflicts(),
            'external_count': self._count_externals(),
            'test_results': self._run_tests(),
            'unused_rules': self._find_unused_rules(),
            'missing_definitions': self._find_missing_definitions(),
            'scanner_lines': self._count_scanner_lines(),
        }
        return self.metrics

    def _count_rules(self):
        """Count rule definitions in grammar.js."""
        try:
            content = Path('grammar.js').read_text(encoding='utf-8')
            # Pattern for rule definitions: rule_name: $ =>
            pattern = r'^\s*[a-zA-Z_][a-zA-Z0-9_]*\s*:\s*\$\s*=>'
            return len(re.findall(pattern, content, re.MULTILINE))
        except Exception as e:
            self.issues.append(f"Could not count rules: {e}")
            return -1

    def _count_conflicts(self):
        """Count conflict declarations."""
        try:
            content = Path('grammar.js').read_text(encoding='utf-8')
            # Find conflicts array and count entries
            match = re.search(r'conflicts:\s*\$\s*=>\s*\[(.*?)\],\s*\n\s*externals:', content, re.DOTALL)
            if match:
                conflicts_content = match.group(1)
                # Count lines with [$. pattern
                return len(re.findall(r'\[\$\.', conflicts_content))
            return 0
        except Exception as e:
            self.issues.append(f"Could not count conflicts: {e}")
            return -1

    def _count_externals(self):
        """Count external scanner tokens."""
        try:
            content = Path('grammar.js').read_text(encoding='utf-8')
            match = re.search(r'externals:\s*\$\s*=>\s*\[(.*?)\],', content, re.DOTALL)
            if match:
                externals_content = match.group(1)
                return len(re.findall(r'\$\.[a-zA-Z_]+', externals_content))
            return 0
        except Exception as e:
            self.issues.append(f"Could not count externals: {e}")
            return -1

    def _count_scanner_lines(self):
        """Count lines in scanner.c."""
        try:
            scanner = Path('src/scanner.c')
            if scanner.exists():
                return len(scanner.read_text(encoding='utf-8').splitlines())
            return 0
        except Exception as e:
            self.issues.append(f"Could not count scanner lines: {e}")
            return -1

    def _run_tests(self):
        """Run tree-sitter test and capture results."""
        try:
            result = subprocess.run(
                ['tree-sitter', 'test'],
                capture_output=True,
                timeout=300
            )
            # Decode with utf-8 to properly handle checkmarks
            output = result.stdout.decode('utf-8', errors='replace') + result.stderr.decode('utf-8', errors='replace')

            # Strip ANSI color codes for reliable parsing
            ansi_escape = re.compile(r'\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])')
            clean_output = ansi_escape.sub('', output)

            # Parse test results
            failures = 0
            passes = 0

            # Look for failure count
            fail_match = re.search(r'(\d+)\s+failures?:', clean_output)
            if fail_match:
                failures = int(fail_match.group(1))

            # Count checkmarks for passes (both UTF-8 checkmark and numbered lines with checkmark)
            passes = clean_output.count('\u2713')  # ✓ character
            if passes == 0:
                # Fallback: count numbered test lines that passed
                passes = len(re.findall(r'^\s*\d+\.\s+\S', clean_output, re.MULTILINE)) - failures

            return {
                'passed': passes,
                'failed': failures,
                'total': passes + failures,
                'success': failures == 0
            }
        except subprocess.TimeoutExpired:
            self.issues.append("Test suite timed out")
            return {'passed': 0, 'failed': -1, 'total': 0, 'success': False}
        except Exception as e:
            self.issues.append(f"Could not run tests: {e}")
            return {'passed': 0, 'failed': -1, 'total': 0, 'success': False}

    def _find_unused_rules(self):
        """Find unused rule definitions."""
        try:
            content = Path('grammar.js').read_text(encoding='utf-8')
            lines = content.split('\n')

            # Find all rule definitions. The `reserved: { name: $ => [...] }`
            # block declares reserved-word SETS whose lines have exactly the
            # shape of a rule definition and are referenced only as the string
            # argument of reserved('name', ...), so every set read as an unused
            # rule the first time one was added -- same false positive, same
            # fix as tools/find_unused_definitions.py.
            defined = set()
            definition_pattern = r'^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*\$\s*=>'
            reserved_indent = None
            for line in lines:
                if reserved_indent is not None:
                    if re.match(r'^ {%d}\},?\s*$' % reserved_indent, line):
                        reserved_indent = None
                    continue
                reserved_open = re.match(r'^(\s*)reserved\s*:\s*\{\s*$', line)
                if reserved_open:
                    reserved_indent = len(reserved_open.group(1))
                    continue
                match = re.match(definition_pattern, line)
                if match:
                    defined.add(match.group(1))

            # Find all rule references
            referenced = set()
            for line in lines:
                for match in re.finditer(r'\$\.([a-zA-Z_][a-zA-Z0-9_]*)', line):
                    referenced.add(match.group(1))

            # Exclude special rules
            special = {'word', 'conflicts', 'extras', 'externals', 'inline',
                      'supertypes', 'precedences', 'source_file'}

            unused = defined - referenced - special
            return sorted(list(unused))
        except Exception as e:
            self.issues.append(f"Could not find unused rules: {e}")
            return []

    def _find_missing_definitions(self):
        """Find referenced but undefined rules."""
        try:
            content = Path('grammar.js').read_text(encoding='utf-8')
            lines = content.split('\n')

            # Find all rule definitions
            defined = set()
            definition_pattern = r'^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*\$\s*=>'
            for line in lines:
                match = re.match(definition_pattern, line)
                if match:
                    defined.add(match.group(1))
            # Rules a JS generator builds under computed keys (B11's valueRunRules:
            # `[n('arm_t')]: $ => ...`) have no `name: $ =>` line; the generated
            # src/grammar.json lists every rule tree-sitter actually saw.
            grammar_json = Path('src/grammar.json')
            if grammar_json.exists():
                defined.update(json.loads(grammar_json.read_text(encoding='utf-8'))['rules'])

            # Find all rule references
            referenced = set()
            for line in lines:
                # Skip comments
                if line.strip().startswith('//'):
                    continue
                for match in re.finditer(r'\$\.([a-zA-Z_][a-zA-Z0-9_]*)', line):
                    referenced.add(match.group(1))

            missing = referenced - defined
            return sorted(list(missing))
        except Exception as e:
            self.issues.append(f"Could not find missing definitions: {e}")
            return []

    def save_baseline(self):
        """Save current metrics as baseline."""
        self.collect_metrics()
        baseline = {
            '_note': BASELINE_NOTE,
            'created': datetime.now().isoformat(),
            'metrics': self.metrics,
            'known_unused': self.metrics.get('unused_rules', []),
            'known_missing': self.metrics.get('missing_definitions', []),
        }
        BASELINE_FILE.write_text(json.dumps(baseline, indent=2), encoding='utf-8')
        return baseline

    def load_baseline(self):
        """Load baseline from file."""
        if not BASELINE_FILE.exists():
            return None
        try:
            return json.loads(BASELINE_FILE.read_text(encoding='utf-8'))
        except Exception:
            return None

    def compare_to_baseline(self, baseline):
        """Compare current metrics to baseline and identify regressions."""
        if not baseline:
            return {'has_baseline': False, 'regressions': [], 'improvements': []}

        current = self.metrics
        base = baseline['metrics']

        regressions = []
        improvements = []

        # Check test failures
        if current['test_results']['failed'] > base['test_results']['failed']:
            regressions.append({
                'type': 'test_failures',
                'message': f"Test failures increased: {base['test_results']['failed']} -> {current['test_results']['failed']}",
                'severity': 'critical'
            })
        elif current['test_results']['failed'] < base['test_results']['failed']:
            improvements.append({
                'type': 'test_failures',
                'message': f"Test failures decreased: {base['test_results']['failed']} -> {current['test_results']['failed']}"
            })

        # Check test count (should not decrease)
        if current['test_results']['total'] < base['test_results']['total']:
            regressions.append({
                'type': 'test_count',
                'message': f"Total tests decreased: {base['test_results']['total']} -> {current['test_results']['total']}",
                'severity': 'warning'
            })

        # Check conflict count (should not increase without reason)
        if current['conflict_count'] > base['conflict_count']:
            regressions.append({
                'type': 'conflicts',
                'message': f"Conflict count increased: {base['conflict_count']} -> {current['conflict_count']}",
                'severity': 'warning'
            })
        elif current['conflict_count'] < base['conflict_count']:
            improvements.append({
                'type': 'conflicts',
                'message': f"Conflict count decreased: {base['conflict_count']} -> {current['conflict_count']}"
            })

        # Check for new unused rules
        known_unused = set(baseline.get('known_unused', []))
        current_unused = set(current.get('unused_rules', []))
        new_unused = current_unused - known_unused
        if new_unused:
            regressions.append({
                'type': 'unused_rules',
                'message': f"New unused rules: {', '.join(sorted(new_unused))}",
                'severity': 'warning'
            })

        # Check for new missing definitions
        known_missing = set(baseline.get('known_missing', []))
        current_missing = set(current.get('missing_definitions', []))
        new_missing = current_missing - known_missing
        if new_missing:
            regressions.append({
                'type': 'missing_definitions',
                'message': f"New missing definitions: {', '.join(sorted(new_missing))}",
                'severity': 'error'
            })

        return {
            'has_baseline': True,
            'regressions': regressions,
            'improvements': improvements,
            'baseline_date': baseline.get('created', 'unknown')
        }

    def generate_report(self, comparison, format='text'):
        """Generate health check report."""
        if format == 'json':
            return json.dumps({
                'metrics': self.metrics,
                'comparison': comparison,
                'issues': self.issues
            }, indent=2)

        lines = []
        lines.append("=" * 70)
        lines.append("GRAMMAR HEALTH CHECK REPORT")
        lines.append("=" * 70)
        lines.append("")

        # Current metrics
        lines.append("CURRENT METRICS:")
        lines.append(f"  Rules defined:     {self.metrics['rule_count']}")
        lines.append(f"  Conflicts:         {self.metrics['conflict_count']}")
        lines.append(f"  External tokens:   {self.metrics['external_count']}")
        lines.append(f"  Scanner lines:     {self.metrics['scanner_lines']}")
        lines.append(f"  Tests passed:      {self.metrics['test_results']['passed']}")
        lines.append(f"  Tests failed:      {self.metrics['test_results']['failed']}")
        lines.append(f"  Unused rules:      {len(self.metrics['unused_rules'])}")
        lines.append("")

        # Comparison
        if comparison['has_baseline']:
            lines.append(f"COMPARISON TO BASELINE ({comparison['baseline_date'][:10]}):")
            lines.append("-" * 50)

            if comparison['regressions']:
                lines.append("")
                lines.append("REGRESSIONS:")
                for reg in comparison['regressions']:
                    severity = reg['severity'].upper()
                    lines.append(f"  [{severity}] {reg['message']}")

            if comparison['improvements']:
                lines.append("")
                lines.append("IMPROVEMENTS:")
                for imp in comparison['improvements']:
                    lines.append(f"  [+] {imp['message']}")

            if not comparison['regressions'] and not comparison['improvements']:
                lines.append("  No changes from baseline")
        else:
            lines.append("NO BASELINE FOUND")
            lines.append("Run with --save-baseline to create one")

        lines.append("")

        # Status
        has_critical = any(r['severity'] == 'critical' for r in comparison.get('regressions', []))
        has_error = any(r['severity'] == 'error' for r in comparison.get('regressions', []))

        if not comparison['has_baseline']:
            # No baseline means nothing was actually compared -- this must never
            # read as a pass. .grammar_baseline.json is tracked in git, so its
            # absence in a real checkout means a broken checkout, not a first run.
            lines.append("STATUS: FAILED - No baseline found; run --save-baseline and commit .grammar_baseline.json")
        elif has_critical or has_error:
            lines.append("STATUS: FAILED - Critical or error regressions detected")
        elif comparison.get('regressions'):
            lines.append("STATUS: WARNING - Non-critical regressions detected")
        else:
            lines.append("STATUS: PASSED")

        lines.append("")
        return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description='Check grammar health and detect regressions')
    parser.add_argument('--save-baseline', action='store_true', help='Save current state as baseline')
    parser.add_argument('--json', action='store_true', help='Output as JSON')
    parser.add_argument('--ci', action='store_true', help='CI mode - exit 1 on any regression')
    args = parser.parse_args()

    checker = GrammarHealthChecker()

    if args.save_baseline:
        baseline = checker.save_baseline()
        print(f"Baseline saved to {BASELINE_FILE}")
        print(f"  Rules: {baseline['metrics']['rule_count']}")
        print(f"  Conflicts: {baseline['metrics']['conflict_count']}")
        print(f"  Tests: {baseline['metrics']['test_results']['passed']} passed, {baseline['metrics']['test_results']['failed']} failed")
        print(f"  Unused rules: {len(baseline['known_unused'])}")
        return 0

    # Collect current metrics
    checker.collect_metrics()

    # Load and compare to baseline
    baseline = checker.load_baseline()
    comparison = checker.compare_to_baseline(baseline)

    # Generate report
    format_type = 'json' if args.json else 'text'
    report = checker.generate_report(comparison, format_type)
    print(report)

    # Exit code for CI
    if args.ci:
        has_critical = any(r['severity'] == 'critical' for r in comparison.get('regressions', []))
        has_error = any(r['severity'] == 'error' for r in comparison.get('regressions', []))
        # A missing baseline means the comparison never ran -- it is not a pass.
        # See STATUS logic in generate_report() for the same reasoning.
        no_baseline = not comparison.get('has_baseline', False)
        if has_critical or has_error or no_baseline:
            return 1

    return 0


if __name__ == '__main__':
    sys.exit(main())
