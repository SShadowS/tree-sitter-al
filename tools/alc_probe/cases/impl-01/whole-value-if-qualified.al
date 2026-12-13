// IMPL-01: a #if around the whole value, each arm one qualified pair; `;` after #endif
// (value A) and `;` inside the arms (value B).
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
codeunit 50102 "Impl2" implements "Dep Iface"
{
    procedure Go()
    begin
    end;
}
enum 50101 "Kind" implements "Dep Iface"
{
    Extensible = true;
    DefaultImplementation = "Dep Iface" = "Impl";

    value(0; "A")
    {
        Implementation =
#if X
            KA."Dep Iface" = KA."Impl"
#else
            KA."Dep Iface" = KA."Impl2"
#endif
            ;
    }
    value(1; "B")
    {
        Implementation =
#if X
            KA."Dep Iface" = KA."Impl";
#else
            "Dep Iface" = KA."Impl2";
#endif
    }
}
