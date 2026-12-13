// Issue #52 case 2: the attribute head and the first arguments are in the arms, the rest `false)]` is shared after `#endif`.
// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #52)
codeunit 50100 "Sample"
{
#if OLD
    [IntegrationEvent(false,
#else
    [IntegrationEvent(true,
#endif
    false)]
    procedure OnSample()
    begin
    end;

    procedure Next()
    begin
    end;
}
