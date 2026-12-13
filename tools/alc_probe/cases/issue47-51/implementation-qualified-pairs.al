// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #47): Implementation and DefaultImplementation with two pairs, one interface qualified
namespace KA;

interface "Dep Iface"
{
    procedure Go();
}
interface "My Iface"
{
    procedure Go();
}
codeunit 50100 "Impl" implements KA."Dep Iface", "My Iface"
{
    procedure Go()
    begin
    end;
}
enum 50101 "Kind" implements KA."Dep Iface", "My Iface"
{
    Extensible = true;
    DefaultImplementation = "My Iface" = "Impl", KA."Dep Iface" = "Impl";

    value(0; "A")
    {
        Implementation = KA."Dep Iface" = "Impl", "My Iface" = "Impl";
    }
    value(1; "B")
    {
        Implementation = "My Iface" = KA."Impl", KA."Dep Iface" = KA.Impl;
    }
}
