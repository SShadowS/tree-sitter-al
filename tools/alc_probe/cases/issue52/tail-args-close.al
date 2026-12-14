// Issue #52 case 1: the arguments and the closing `)]` are in the arms, the attribute head is shared before `#if`.
// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #52)
codeunit 50100 "Sample"
{
    [IntegrationEvent(
#if OLD
    false, false)]
#else
    true, false)]
#endif
    procedure OnSample()
    begin
    end;

    procedure Next()
    begin
    end;
}
