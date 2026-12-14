// Issue #52, deferred site (item 116): a variable attribute whose `]` is in the arms. Not parsed by the fix (object-body level only).
// Fixture issue52_split_attribute_gap_test.txt#Issue 52 gap: a variable attribute cut by %23if (object-body level only)#0
// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #52)
codeunit 50100 "Sample"
{
    procedure Main()
    var
        [NonDebuggable
#if OLD
        ]
#else
        ]
#endif
        Secret: Text;
    begin
        Secret := 'x';
    end;
}
