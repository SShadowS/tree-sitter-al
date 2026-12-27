// expect: * accept
// source: issue #46: each arm extends another parent
interface IBaseA
{
    procedure A(): Integer;
}

interface IBaseB
{
    procedure B(): Integer;
}

#if X
interface ISplit extends IBaseA
#else
interface ISplit extends IBaseB
#endif
{
    procedure S(): Integer;
}
