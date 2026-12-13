// IMPL-01: a ONE-pair Implementation / DefaultImplementation / UnknownValueImplementation whose
// interface, implementation or both are namespace-qualified, any spelling of the name.
// expect: * accept
// source: recorded by IMPL-01, 2026-12-13, alc 18.0.41 (deferred item 117.1)
namespace KA;

interface "Dep Iface"
{
    procedure Go();
}
codeunit 50100 "Impl" implements "Dep Iface"
{
    procedure Go()
    begin
    end;
}
enum 50101 "Kind" implements "Dep Iface"
{
    Extensible = true;
    DefaultImplementation = KA."Dep Iface" = KA."Impl";
    UnknownValueImplementation = "Dep Iface" = KA.Impl;

    value(0; "A")
    {
        Implementation = KA."Dep Iface" = "Impl";
    }
    value(1; "B")
    {
        Implementation = "Dep Iface" = KA."Impl";
    }
    value(2; "C")
    {
        IMPLEMENTATION = KA."Dep Iface" = KA."Impl";
    }
}
