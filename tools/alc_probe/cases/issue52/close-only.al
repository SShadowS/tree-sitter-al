// Issue #52 case 3: only the closing `]` is in the arms.
// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #52)
codeunit 50100 "Sample"
{
    [TryFunction
#if OLD
    ]
#else
    ]
#endif
    procedure Try()
    begin
    end;
}
