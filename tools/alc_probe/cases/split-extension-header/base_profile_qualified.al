// expect: * accept
// source: alsem 2026-12-27: a profile extension's base in the branches, one namespace-qualified
namespace My.Ns;

page 50100 "My RC"
{
    PageType = RoleCenter;
}

profile "P1"
{
    Caption = 'One';
    RoleCenter = "My RC";
}

profile "P2"
{
    Caption = 'Two';
    RoleCenter = "My RC";
}

profileextension "E" extends
#if A
"P1"
#else
My.Ns."P2"
#endif
{
}
